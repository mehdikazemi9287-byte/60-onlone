#!/usr/bin/env bash
# Safe in-place upgrade of the existing SQLite + nginx deployment on 60online-prod
# (the stack in /opt/60online, data in /srv/60online/data) to the code in this checkout.
#
#   sudo bash deploy/sqlite-upgrade.sh stage      # test new code on a COPY of the live DB (ports 8100/3100); live site untouched
#   sudo bash deploy/sqlite-upgrade.sh switch     # fresh backup, stop old stack, start new code on the live DB (ports 8000/3000)
#   sudo bash deploy/sqlite-upgrade.sh rollback   # stop new stack, restore the pre-switch DB copy, start the old stack again
#   sudo bash deploy/sqlite-upgrade.sh status
#
# nginx is not touched: it keeps proxying 127.0.0.1:3000 (frontend) and :8000 (backend).
# Production DB is never modified by "stage". "switch" and "rollback" need explicit owner approval (AGENTS.md rule 11)
# (since D-2026-11-29-1: the owner's merge into deploy/production on GitHub, see docs/runbooks/autodeploy-fa.md).
# Owner's absolute rule: this script never deletes anything. An older stage copy is renamed to
# $STAGE.prev-<ts>; old DB files are moved into the backup dir. Disk cleanup is done only by the owner, manually.
set -euo pipefail

NEW="$(cd "$(dirname "$0")/.." && pwd)"
OLD=/opt/60online
LIVE=/srv/60online/data
STAGE=/srv/60online-stage/data
BK=/root/backups-60online
ENV_FILE="$OLD/secrets/backend.env"
TS=$(date +%Y%m%d-%H%M)
# Deployed commit, shown as build_sha in /api/v1/health (env GIT_SHA wins; set by deploy/release.sh).
GIT_SHA="${GIT_SHA:-$(git -C "$NEW" rev-parse HEAD 2>/dev/null || echo unknown)}"
# PyPI index for the backend build; set PIP_MIRROR=... when pypi.org is unreachable from the host
PIP_MIRROR="${PIP_MIRROR:-${2:-https://pypi.org/simple}}"   # or 2nd argument: stage <index-url>

PGL="$NEW/deploy/pg-live.sh"   # PostgreSQL (docs/POSTGRES-MOVE-FA.md); everything below stays SQLite until "pg-live.sh enabled"
pg_on() { SEC="$OLD/secrets" bash "$PGL" enabled; }

need() { [ -f "$ENV_FILE" ] || { echo "!! $ENV_FILE not found"; exit 1; }; }

# compose file for a stack: $1=project $2=data dir $3=backend port $4=frontend port
write_compose() {
  local envs="[\"$ENV_FILE\"]" url='DATABASE_URL: sqlite:////data/60online.db' nets='[default]' extra=''
  if pg_on; then   # DATABASE_URL (with its password) then comes from the secrets folder, never from this file
    local f=pg-live.env; [ "$1" = sixty ] || f=pg-stage.env
    envs="[\"$ENV_FILE\", \"$OLD/secrets/$f\"]"; url='PGAPPNAME: 60online'; nets='[default, sixtydb]'
    extra=$'networks:\n  sixtydb: { external: true }'
  fi
  cat >"$NEW/deploy/.compose-$1.yml" <<YML
name: $1
services:
  backend:
    build:
      context: $NEW/backend
      args: { PIP_INDEX_URL: "$PIP_MIRROR" }
    env_file: $envs
    environment:
      APP_ENV: staging
      SEED_ON_START: "0"
      $url
      MEDIA_ROOT: /data/admin-media
      DOCUMENT_STORAGE_DIR: /data/documents
      PORT: "8000"
      RATE_LIMIT_PER_MINUTE: "120"
      RATE_LIMIT_EXEMPT_HOSTS: frontend   # Next.js renderer (direct peer only); visitors stay limited
      TRUSTED_PROXY_HOPS: "1"
      CORS_ORIGINS: https://60online.ir,https://www.60online.ir
      GIT_SHA: "$GIT_SHA"
    volumes: ["$2:/data"]
    networks: $nets
    ports: ["127.0.0.1:$3:8000"]
    restart: always
    tmpfs: [/tmp]
    security_opt: ["no-new-privileges:true"]
    mem_limit: 768m
  frontend:
    build:
      context: $NEW/frontend
      args: { NEXT_PUBLIC_API_URL: "", NEXT_PUBLIC_MAIN_SITE: "https://60online.ir" }
    environment:
      NODE_ENV: production
      BACKEND_INTERNAL_URL: http://backend:8000
      GIT_SHA: "$GIT_SHA"
    ports: ["127.0.0.1:$4:3000"]
    depends_on: { backend: { condition: service_healthy } }
    restart: always
    security_opt: ["no-new-privileges:true"]
    mem_limit: 768m
$extra
YML
  echo "$NEW/deploy/.compose-$1.yml"
}

counts() {  # row counts of key tables in a sqlite file
  python3 - "$1" <<'PY'
import sqlite3, sys
c = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
names = [r[0] for r in c.execute("select name from sqlite_master where type='table'")]
for t in ("products", "offers", "suppliers", "orders", "users", "organizations"):
    if t in names:
        print(f"  {t:14s} {c.execute(f'select count(*) from {t}').fetchone()[0]}")
for t in ("schema_migrations", "schema_version", "_migrations"):
    if t in names:
        print(f"  {t}: {c.execute(f'select count(*) from {t}').fetchone()[0]} rows")
PY
}

wait_health() {  # $1=port
  for _ in $(seq 1 60); do
    curl -fsS "http://127.0.0.1:$1/api/v1/health" >/dev/null 2>&1 && { echo "  backend :$1 healthy"; return 0; }
    sleep 5
  done
  echo "!! backend :$1 not healthy"; return 1
}

snapshot() {  # consistent copy of the live DB (sqlite online backup) + media; never overwrites an older backup
  [ -e "$BK/$TS" ] && TS="$TS-$(date +%S)-$$"
  mkdir -p "$BK/$TS" && chmod 700 "$BK"
  python3 -c "import sqlite3;s=sqlite3.connect('$LIVE/60online.db');d=sqlite3.connect('$BK/$TS/60online.db');s.backup(d);d.close();s.close()"
  cp -a "$LIVE/admin-media" "$BK/$TS/" 2>/dev/null || true
  if pg_on; then bash "$PGL" dump "$BK/$TS/pg.dump"; fi
  echo "  backup: $BK/$TS"
}

case "${1:-status}" in
  stage)
    need
    F=$(write_compose sixtystage "$STAGE" 8100 3100)
    # A stage stack left running from an earlier attempt still holds the previous DB copy and would not
    # re-run migrations on the fresh copy: always stop it first (stage only; live stack untouched; no -v).
    docker compose -f "$F" down --remove-orphans >/dev/null 2>&1 || true
    echo "== 1. copy live DB to $STAGE"
    if [ -e "$STAGE" ]; then   # never delete: rename the previous stage copy aside
      PREV="$STAGE.prev-$(date +%Y%m%d-%H%M%S)"; [ -e "$PREV" ] && PREV="$PREV-$$"
      mv "$STAGE" "$PREV" && echo "  previous stage copy kept at $PREV (manual cleanup by the owner only)"
    fi
    mkdir -p "$STAGE"
    python3 -c "import sqlite3;s=sqlite3.connect('$LIVE/60online.db');d=sqlite3.connect('$STAGE/60online.db');s.backup(d);d.close();s.close()"
    cp -a "$LIVE/admin-media" "$STAGE/" 2>/dev/null || true
    chown 10001:10001 "$(dirname "$STAGE")" && chown -R 10001:10001 "$STAGE"
    if pg_on; then bash "$PGL" stage-refresh; bash "$PGL" counts sixty_stage; else echo "== before (copy):"; counts "$STAGE/60online.db"; fi
    echo "== 2. build + start new code on ports 8100/3100 (build $GIT_SHA)"
    docker compose -f "$F" up -d --build --force-recreate
    wait_health 8100
    echo "== 3. after migrations:"; if pg_on; then bash "$PGL" counts sixty_stage; else counts "$STAGE/60online.db"; fi
    docker compose -f "$F" logs --tail 15 backend
    for p in /api/v1/health/ready /api/v1/products; do
      printf '  %-40s %s\n' "$p" "$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:8100$p")"
    done
    printf '  %-40s %s\n' "frontend /" "$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3100/)"
    echo "== stage done. Live site untouched. Next (after approval): bash $0 switch"
    ;;
  switch)
    need
    echo "== 1. fresh backup of live DB"; snapshot
    # Build first, while the old stack still serves the site: a failed build stops here with nothing changed.
    F=$(write_compose sixty "$LIVE" 8000 3000)
    echo "== 2. build new images (build $GIT_SHA; live site still on the old code)"
    docker compose -f "$F" build || { echo "!! build failed — live site NOT changed"; exit 1; }
    echo "== 3. stop stage + old stack (no -v: volumes and data stay)"
    [ -f "$NEW/deploy/.compose-sixtystage.yml" ] && docker compose -f "$NEW/deploy/.compose-sixtystage.yml" down || true
    (cd "$OLD" && docker compose down)
    if [ "${PG_MOVE:-0}" = 1 ]; then   # approved move, rehearsed minutes ago on a copy; any failure keeps the site on SQLite
      docker ps -q --filter label=com.docker.compose.project=sixty | xargs -r docker stop -t 20 >/dev/null
      echo "== 3b. move to PostgreSQL (site paused)"
      if bash "$PGL" move "$BK/$TS"; then MOVED=1; F=$(write_compose sixty "$LIVE" 8000 3000)
      else echo "!! move did not finish: the site starts on SQLite as before"; fi
    fi
    echo "== 4. start new code on live DB (8000/3000)"
    # "up" itself fails when the backend stays unhealthy (the frontend waits for it): that must reach the fallback below
    up=1; docker compose -f "$F" up -d || up=0
    if [ "$up" = 0 ] || ! wait_health 8000; then
      if [ "${MOVED:-0}" = 1 ]; then   # nobody could write yet, so the SQLite file is still complete: go back at once
        echo "!! the site did not start on PostgreSQL: back to SQLite now"
        docker compose -f "$F" logs --tail 40 backend || true
        docker compose -f "$F" stop backend || true
        bash "$PGL" off; F=$(write_compose sixty "$LIVE" 8000 3000)
        docker compose -f "$F" up -d
        wait_health 8000 || { echo "!! failed — run: bash $0 rollback"; exit 1; }
      else echo "!! failed — run: bash $0 rollback"; exit 1; fi
    fi
    if pg_on; then bash "$PGL" counts; else counts "$LIVE/60online.db"; fi
    echo "$TS" > "$BK/last-switch"
    echo "$TS $GIT_SHA $NEW" >> "$BK/switch-history"
    echo "== switched. If anything looks wrong: bash $0 rollback"
    ;;
  rollback)
    TSB=$(cat "$BK/last-switch")
    if pg_on; then
      docker compose -f "$NEW/deploy/.compose-sixty.yml" stop backend || true
      if [ -f "$BK/$TSB/pg.dump" ]; then bash "$PGL" restore "$BK/$TSB/pg.dump"
      else bash "$PGL" off; write_compose sixty "$LIVE" 8000 3000 >/dev/null; fi   # the last switch was the move itself
      docker compose -f "$NEW/deploy/.compose-sixty.yml" up -d
      wait_health 8000; exit
    fi
    echo "== restore DB from $BK/$TSB and start old stack"
    docker compose -f "$NEW/deploy/.compose-sixty.yml" down || true
    # the old stack in $OLD still reads the pre-rename file name 70online.db
    FD="$BK/failed-$TS"; [ -e "$FD" ] && FD="$FD-$(date +%S)-$$"
    mkdir -p "$FD" && mv "$LIVE"/60online.db* "$LIVE"/70online.db* "$FD/" 2>/dev/null || true
    SRC="$BK/$TSB/70online.db"; [ -f "$SRC" ] || SRC="$BK/$TSB/60online.db"
    cp -a "$SRC" "$LIVE/70online.db" && chown 10001:10001 "$LIVE/70online.db"
    (cd "$OLD" && docker compose up -d)
    wait_health 8000
    ;;
  status)
    docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'
    df -h / | tail -1; free -h | sed -n 2p
    if pg_on; then echo "live (PostgreSQL):"; bash "$PGL" counts; else echo "live:"; counts "$LIVE/60online.db"; fi
    [ -f "$STAGE/60online.db" ] && { echo "stage:"; counts "$STAGE/60online.db"; } || true
    ;;
  *) echo "usage: $0 stage|switch|rollback|status"; exit 2 ;;
esac
