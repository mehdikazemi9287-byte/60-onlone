#!/usr/bin/env bash
# Generic release for 60online-prod (decision D-2026-11-29-1). Replaces the per-release scripts
# deploy/release-YYYYMMDD.sh (they are kept for history). Normally run by the auto-deploy agent
# (deploy/autodeploy/agent.sh) from a fresh checkout /opt/60online-rel-<ts>-<sha7> after the owner merged
# a PR into deploy/stage (-> "stage") or deploy/production (-> "full") on GitHub.
#
#   sudo bash deploy/release.sh stage        # images tagged prev-<ts>; new code on a COPY of the live DB (3100/8100) + checks
#   sudo bash deploy/release.sh full         # stage + checks, then switch live (fresh DB backup first) + live checks
#   sudo bash deploy/release.sh rollback [f] # code-only rollback to the images/compose recorded before the last switch
#   sudo bash deploy/release.sh rollback-db  # passthrough to sqlite-upgrade.sh rollback (restores the pre-switch DB backup)
#   sudo bash deploy/release.sh status
#
# Fail-closed: any failed stage check stops before "switch" (live site untouched); exit code != 0 on any failure.
# Owner's absolute rule: nothing is deleted here (no rm, no prune, no image/volume removal, no "down -v"), with ONE
# owner-approved exception (2026-12-03): retention() after a successful live switch keeps the 2 newest rollback points.
set -euo pipefail

NEW="$(cd "$(dirname "$0")/.." && pwd)"
UP="$NEW/deploy/sqlite-upgrade.sh"
HIST="${RELEASE_HISTORY_DIR:-/root/backups-60online/releases}"   # small text records, one per release
LIVE_HOST=60online.ir
TS=$(date +%Y%m%d-%H%M%S)
GIT_SHA="${GIT_SHA:-$(git -C "$NEW" rev-parse HEAD 2>/dev/null || echo unknown)}"
export GIT_SHA

code() { curl -s -o /dev/null -m 20 -w '%{http_code}' "$@" || true; }  # never aborts: a refused connection prints 000
wait_up() {  # $1=url: wait up to 120s until it answers anything but 000
  for _ in $(seq 1 60); do [ "$(code "$1")" != 000 ] && return 0; sleep 2; done; return 0
}
health_field() {  # $1=port $2=field of /api/v1/health -> value, or empty
  curl -s -m 20 "http://127.0.0.1:$1/api/v1/health" 2>/dev/null | python3 -c '
import json, sys
try:
    v = json.load(sys.stdin).get(sys.argv[1], "")
except Exception:
    v = ""
print("" if v is None else v)' "$2" 2>/dev/null || true
}
live_code() {  # $1=path through nginx exactly as a visitor reaches it (TLS + Host 60online.ir), http fallback
  local c
  c=$(code --resolve "$LIVE_HOST:443:127.0.0.1" "https://$LIVE_HOST$1")
  [ "$c" = 000 ] && c=$(code -H "Host: $LIVE_HOST" "http://127.0.0.1$1")
  echo "$c"
}
die() { echo "!! $*"; exit 1; }

preflight() {
  [ "$(id -u)" = 0 ] || die "run as root"
  [ -f "$UP" ] || die "$UP missing"
  command -v docker >/dev/null || die "docker not installed"
  docker compose version >/dev/null 2>&1 || die "docker compose plugin missing"
  echo "== release $TS  code: $NEW  commit: $GIT_SHA"
  git -C "$NEW" log --oneline -1 2>/dev/null || true
}

tag_prev() {  # extra tags only (nothing is overwritten or removed): instant code rollback target
  local img
  for img in sixty-backend sixty-frontend; do
    if docker image inspect "$img:latest" >/dev/null 2>&1; then
      docker tag "$img:latest" "$img:prev-$TS" && echo "  tagged $img:prev-$TS"
    else
      echo "  (no $img:latest yet: nothing to tag)"
    fi
  done
}

record_live() {  # what runs on :8000 now -> $HIST/$TS.env (used by "rollback")
  local id project files wd
  mkdir -p "$HIST" && chmod 700 "$HIST"
  id=$(docker ps --filter publish=8000 --format '{{.ID}}' | head -n 1)
  project=""; files=""; wd=""
  if [ -n "$id" ]; then
    project=$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' "$id" 2>/dev/null || true)
    files=$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' "$id" 2>/dev/null || true)
    wd=$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$id" 2>/dev/null || true)
  fi
  {
    echo "REL_TS='$TS'"
    echo "PREV_TAG='prev-$TS'"
    echo "PREV_PROJECT='$project'"
    echo "PREV_CONFIG='$files'"
    echo "PREV_WORKDIR='$wd'"
    echo "PREV_SHA='$(health_field 8000 build_sha)'"
    echo "NEW_SHA='$GIT_SHA'"
    echo "NEW_DIR='$NEW'"
  } >"$HIST/$TS.env"
  cp "$HIST/$TS.env" "$HIST/last.env"
  echo "  live before switch recorded: $HIST/$TS.env (project=${project:-none})"
}

stage_checks() {  # stage stack on 3100/8100; returns 1 on any failure
  local FAIL=0 p c e a sv lv bs
  wait_up http://127.0.0.1:3100/
  for p in / /pack-builder /cart /checkout /login /search /account; do
    c=$(code "http://127.0.0.1:3100$p"); printf '  stage %-28s %s\n' "$p" "$c"; [ "$c" = 200 ] || FAIL=1
  done
  c=$(code http://127.0.0.1:8100/api/v1/health/ready); printf '  stage %-28s %s\n' /api/v1/health/ready "$c"; [ "$c" = 200 ] || FAIL=1
  # routes must exist and refuse anonymous callers: 401, not 404
  for e in /api/v1/auth/me /api/v1/cart/summary /api/v1/me/addresses /api/v1/auth/mfa/status; do
    a=$(code "http://127.0.0.1:8100$e"); printf '  stage %-28s %s (expect 401)\n' "$e" "$a"; [ "$a" = 401 ] || FAIL=1
  done
  sv=$(health_field 8100 schema_version); lv=$(health_field 8000 schema_version)
  printf '  schema_version stage=%s live=%s\n' "${sv:-?}" "${lv:-?}"
  if ! [[ "$sv" =~ ^[0-9]+$ ]]; then echo "  !! stage schema_version missing"; FAIL=1
  elif ! [[ "$lv" =~ ^[0-9]+$ ]]; then echo "  (live reports no schema_version: older code, comparison skipped)"
  elif [ $((10#$sv)) -lt $((10#$lv)) ]; then echo "  !! stage schema older than live"; FAIL=1
  fi
  bs=$(health_field 8100 build_sha); printf '  stage build_sha %s\n' "${bs:-?}"
  if [[ "$GIT_SHA" =~ ^[0-9a-f]{40}$ ]] && [ "$bs" != "$GIT_SHA" ]; then echo "  !! stage is not running $GIT_SHA"; FAIL=1; fi
  return "$FAIL"
}

live_checks() {  # after switch, through nginx; returns 1 on any failure
  local FAIL=0 p c bs
  wait_up http://127.0.0.1:3000/
  for p in / /pack-builder /cart /checkout /login /search /account /api/v1/health/ready; do
    c=$(live_code "$p"); printf '  live  %-28s %s\n' "$p" "$c"; [ "$c" = 200 ] || FAIL=1
  done
  c=$(live_code /api/v1/auth/me); printf '  live  %-28s %s (expect 401)\n' /api/v1/auth/me "$c"; [ "$c" = 401 ] || FAIL=1
  # every JS chunk the homepage references must load through nginx (2026-11-30: a page can be 200 while its chunks fail)
  local u n=0 bad=0
  for u in $(curl -s -m 20 -H "Host: $LIVE_HOST" http://127.0.0.1/ | grep -o '/_next/static/[^"]*\.js' | sort -u); do
    n=$((n+1)); c=$(live_code "$u"); [ "$c" = 200 ] || { bad=$((bad+1)); printf '  live  %-60s %s\n' "$u" "$c"; }
  done
  printf '  live  homepage JS chunks: %s checked, %s failed\n' "$n" "$bad"; { [ "$n" -gt 0 ] && [ "$bad" = 0 ]; } || FAIL=1
  # same through the public CDN (ArvanCloud), which may have cached an error from the switch window; report only
  local cb=0
  for u in $(curl -s -m 20 "https://$LIVE_HOST/?r=$TS" | grep -o '/_next/static/[^"]*\.js' | sort -u); do
    c=$(code "https://$LIVE_HOST$u"); [ "$c" = 200 ] || { cb=$((cb+1)); printf '  cdn   %-60s %s\n' "$u" "$c"; }
  done
  [ "$cb" = 0 ] && echo "  cdn   homepage JS chunks OK" || echo "  !! cdn serves $cb chunk(s) with errors: purge the ArvanCloud cache for $LIVE_HOST (owner-approved action)"
  bs=$(health_field 8000 build_sha); printf '  live  build_sha %s (environment=%s)\n' "${bs:-?}" "$(health_field 8000 environment)"
  if [[ "$GIT_SHA" =~ ^[0-9a-f]{40}$ ]] && [ "$bs" != "$GIT_SHA" ]; then echo "  !! live is not running $GIT_SHA"; FAIL=1; fi
  return "$FAIL"
}

rollback_block() {
  cat <<TXT
== Rollback (code only, keeps all data; DB migrations are additive so older code ignores new columns):
   sudo bash $NEW/deploy/release.sh rollback $HIST/$TS.env
   (or in GitHub: "Revert" the merged pull request into deploy/production and merge the revert)
   Full DB restore, only if data is damaged (loses everything written after the switch):
   sudo bash $NEW/deploy/release.sh rollback-db
TXT
}

do_stage() {
  echo "== 1. tag running images for rollback (prev-$TS)"; tag_prev
  echo "== 2. stage on a DB copy (live site untouched; migrations run on the copy)"
  bash "$UP" stage || die "stage failed: live site NOT changed"
  echo "== 3. stage checks"
  stage_checks || die "stage check failed: live site NOT changed"
  echo "== stage OK ($GIT_SHA)"
}

retention() {  # owner rule 2026-12-03: after a successful live switch keep only the 2 newest rollback points
  # (image tags prev-*) and the 2 newest /opt/60online-rel-* checkouts (+ any folder a running container uses).
  # Never touches databases, backups, media, :latest or other tags.
  local r t inuse keep d
  for r in sixty-backend sixty-frontend; do
    for t in $(docker images "$r" --format '{{.Tag}}' | grep '^prev-' | sort -r | tail -n +3); do
      docker rmi "$r:$t" >/dev/null 2>&1 && echo "  retention: untagged $r:$t" || true
    done
  done
  docker image prune -f >/dev/null 2>&1 || true
  inuse=$(docker ps -q | xargs -r docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' 2>/dev/null | sort -u)
  keep=$(ls -1dt /opt/60online-rel-* 2>/dev/null | head -n 2)
  for d in $(ls -1dt /opt/60online-rel-* 2>/dev/null); do
    echo "$keep" | grep -qx "$d" && continue; echo "$inuse" | grep -qx "$d" && continue
    rm -rf "$d" && echo "  retention: removed $d"
  done
  df -h / | tail -1
}

case "${1:-status}" in
  stage)
    preflight; do_stage
    # PostgreSQL move, rehearsal on the stage COPY only (owner approval 2026-12-24); its result never fails the stage
    bash "$NEW/deploy/pg-rehearsal.sh" || echo "  !! PostgreSQL rehearsal did not pass (live site and stage untouched)" ;;
  full)
    preflight; do_stage
    # PostgreSQL rehearsal on the stage copy (owner approval 2026-12-24 and 25), until it has passed once; the server may not
    # follow deploy/stage, so it also runs here. It never changes the live database and never stops the release.
    if ! grep -qs '^passed-' /srv/60online/data/ops/pg-rehearsal.status && ! bash "$NEW/deploy/pg-live.sh" wanted; then
      bash "$NEW/deploy/pg-rehearsal.sh" || echo "  !! PostgreSQL rehearsal did not pass; the release goes on with SQLite"
    fi
    echo "== 4. record live, switch (fresh backup first, then migrations on the live DB)"
    record_live
    # owner's VandaPay test gateway (approved 2026-12-23); a failure here never blocks the release
    bash "$NEW/deploy/vandapay/connect.sh" || echo "  !! vandapay test gateway not configured; release continues without it"
    # owner-approved move to PostgreSQL: rehearsal on the stage copy must pass first, otherwise the release goes on with SQLite
    export PG_MOVE=0
    if bash "$NEW/deploy/pg-live.sh" wanted; then
      echo "== 4b. PostgreSQL: rehearsal on the copy, then the server"
      if bash "$NEW/deploy/pg-rehearsal.sh" && bash "$NEW/deploy/pg-live.sh" install; then PG_MOVE=1
      else echo "  !! PostgreSQL not ready: this release stays on SQLite"; fi
    fi
    if ! bash "$UP" switch; then rollback_block; die "switch failed"; fi
    echo "== 5. live checks"
    if ! live_checks; then rollback_block; die "live check failed (site switched to $GIT_SHA)"; fi
    echo "== live OK: $GIT_SHA"; rollback_block
    echo "== 6. retention (keep 2 newest rollback points)"; retention || true
    echo "== 7. cleanup of old test copies and build cache (owner request 2026-12-26)"; bash "$NEW/deploy/cleanup.sh" || true ;;
  rollback)
    [ "$(id -u)" = 0 ] || die "run as root"
    f="${2:-$HIST/last.env}"; [ -f "$f" ] || die "no release record $f"
    # shellcheck disable=SC1090
    . "$f"
    echo "== code rollback to what ran before release $REL_TS (build ${PREV_SHA:-?})"
    [ -n "${PREV_CONFIG:-}" ] || die "record has no previous compose file; use rollback-db or restore manually"
    [ -d "${PREV_WORKDIR:-}" ] || die "previous working dir '${PREV_WORKDIR:-}' missing: nothing changed"
    if [ "${PREV_PROJECT:-}" = sixty ]; then
      for img in sixty-backend sixty-frontend; do
        docker image inspect "$img:$PREV_TAG" >/dev/null 2>&1 || die "image $img:$PREV_TAG missing"
      done
      for img in sixty-backend sixty-frontend; do docker tag "$img:$PREV_TAG" "$img:latest"; done
    else  # previous stack was another compose project (e.g. the legacy /opt/60online): stop ours first (no -v)
      [ -f "$NEW_DIR/deploy/.compose-sixty.yml" ] && docker compose -f "$NEW_DIR/deploy/.compose-sixty.yml" down || true
    fi
    args=(); IFS=',' read -r -a cf <<<"$PREV_CONFIG"; for x in "${cf[@]}"; do args+=(-f "$x"); done
    # going back across the PostgreSQL move: the previous stack reads the SQLite file, so the marker goes off too
    if bash "$NEW/deploy/pg-live.sh" enabled && grep -q 'sqlite:////data' "${cf[@]}"; then bash "$NEW/deploy/pg-live.sh" off; fi
    (cd "${PREV_WORKDIR:-/}" && docker compose -p "$PREV_PROJECT" "${args[@]}" up -d)
    wait_up http://127.0.0.1:8000/api/v1/health
    echo "  live build_sha now: $(health_field 8000 build_sha) (was $NEW_SHA)"
    echo "$TS rollback-of $REL_TS" >>"$HIST/rollback-history" ;;
  rollback-db)
    echo "!! restores the DB backup taken right before the last switch; data written after it is moved aside, not deleted"
    bash "$UP" rollback ;;
  status)
    echo "live : build_sha=$(health_field 8000 build_sha) schema=$(health_field 8000 schema_version) env=$(health_field 8000 environment)"
    echo "stage: build_sha=$(health_field 8100 build_sha) schema=$(health_field 8100 schema_version)"
    [ -f "$HIST/last.env" ] && { echo "last release record ($HIST/last.env):"; sed 's/^/  /' "$HIST/last.env"; } || true
    bash "$UP" status || true ;;
  *) echo "usage: $0 stage|full|rollback [record.env]|rollback-db|status"; exit 2 ;;
esac
