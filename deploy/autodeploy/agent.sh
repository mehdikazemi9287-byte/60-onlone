#!/usr/bin/env bash
# 60Online auto-deploy agent (decision D-2026-11-29-1: a release reaches the site only after the owner
# approves it on GitHub). Pull model: the server asks GitHub; GitHub never connects to the server and holds
# no server secret. Run as root by 60online-autodeploy.timer (every 3 min, oneshot, never overlapping).
#
# For each target (stage, production) it reads the SHA of branch deploy/<target> with "git ls-remote".
#   - first time a branch is seen: SHA recorded as baseline, nothing deployed (creating a branch is not a release)
#   - SHA equal to the last handled SHA (success OR failure): nothing happens (a failed SHA is never retried)
#   - new SHA: shallow checkout of exactly that commit into /opt/60online-rel-<YYYYmmdd-HHMM>-<sha7>, verify
#     HEAD == SHA, then "bash deploy/release.sh stage" (stage) or "bash deploy/release.sh full" (production)
# Nothing is ever deleted: checkouts, logs and state records stay until the owner removes them by hand.
#
# Test/override variables (defaults are the server values):
#   AUTODEPLOY_CONF, AUTODEPLOY_REMOTE, AUTODEPLOY_TARGETS, AUTODEPLOY_STATE_DIR, AUTODEPLOY_LOG_DIR,
#   AUTODEPLOY_REL_ROOT, AUTODEPLOY_LOCK, AUTODEPLOY_RELEASE_TIMEOUT (seconds), AUTODEPLOY_DRY_RUN=1
#   (checkout is done, release.sh is NOT run and the run counts as success).
set -euo pipefail
umask 022

CONF="${AUTODEPLOY_CONF:-/etc/60online-autodeploy.env}"
if [ -f "$CONF" ]; then set -a; # shellcheck disable=SC1090
  . "$CONF"; set +a; fi

REMOTE="${AUTODEPLOY_REMOTE:-https://github.com/mehdikazemi9287-byte/60-onlone}"
TARGETS="${AUTODEPLOY_TARGETS:-stage production}"
STATE="${AUTODEPLOY_STATE_DIR:-/var/lib/60online-autodeploy}"
LOGS="${AUTODEPLOY_LOG_DIR:-/var/log/60online-autodeploy}"
REL_ROOT="${AUTODEPLOY_REL_ROOT:-/opt}"
LOCK="${AUTODEPLOY_LOCK:-/run/lock/60online-autodeploy.lock}"
RELEASE_TIMEOUT="${AUTODEPLOY_RELEASE_TIMEOUT:-7200}"
DRY="${AUTODEPLOY_DRY_RUN:-0}"

now() { date '+%Y-%m-%dT%H:%M:%S%z'; }
say() { echo "$(now) $*"; }
note() { say "$*"; say "$*" >>"$LOGS/agent.log"; }   # state changes and errors also go to agent.log

mkdir -p "$STATE" "$LOGS"
chmod 700 "$STATE"

exec 9>"$LOCK"
if ! flock -n 9; then say "another run is still in progress: skipping this one"; exit 0; fi

write_status() {  # $1=target $2=sha $3=result $4=started $5=finished $6=checkout $7=log $8=detail
  local tmp="$STATE/.last.json.tmp"
  printf '{"target":"%s","branch":"deploy/%s","sha":"%s","result":"%s","started":"%s","finished":"%s","checkout":"%s","log":"%s","detail":"%s"}\n' \
    "$1" "$1" "$2" "$3" "$4" "$5" "$6" "$7" "$8" >"$tmp"
  cp "$tmp" "$STATE/$1.last.json"
  mv -f "$tmp" "$STATE/last.json"
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$5" "$1" "$2" "$3" "$6" "$7" >>"$STATE/history.tsv"
}

checkout() {  # $1=sha $2=dir: exactly that commit, verified
  local sha="$1" dir="$2" head
  # called inside "if": errexit is off here, so every step checks its own result
  mkdir -p "$dir" || return 1
  git -C "$dir" init -q || return 1
  git -C "$dir" remote get-url origin >/dev/null 2>&1 || git -C "$dir" remote add origin "$REMOTE" || return 1
  git -C "$dir" fetch -q --depth 1 origin "$sha" || { echo "fetch of $sha failed"; return 1; }
  git -C "$dir" -c advice.detachedHead=false checkout -q --detach FETCH_HEAD || return 1
  head=$(git -C "$dir" rev-parse HEAD) || return 1
  [ "$head" = "$sha" ] || { echo "checked-out HEAD $head != $sha"; return 1; }
  [ -f "$dir/deploy/release.sh" ] || { echo "deploy/release.sh missing in $sha"; return 1; }
}

handle() {  # $1=target
  local t="$1" mode branch out sha handled ts dir log started rc result detail
  case "$t" in stage) mode=stage ;; production) mode=full ;; *) note "unknown target '$t': ignored"; return 0 ;; esac
  branch="deploy/$t"

  # A run that was cut off (power loss, kill) is recorded as failed and never resumed or retried.
  if [ -f "$STATE/$t.inprogress" ]; then
    read -r sha dir log started <"$STATE/$t.inprogress" || true
    write_status "$t" "${sha:-?}" interrupted "${started:-?}" "$(now)" "${dir:-}" "${log:-}" "previous run was cut off"
    echo "${sha:-?}" >>"$STATE/$t.failed"
    mv -f "$STATE/$t.inprogress" "$STATE/$t.inprogress.seen-$(date +%Y%m%d-%H%M%S)"
    note "$t: previous run of ${sha:-?} was interrupted: recorded as failed, not retried"
  fi

  rc=0
  out=$(git ls-remote --exit-code "$REMOTE" "refs/heads/$branch" 2>&1) || rc=$?
  if [ "$rc" != 0 ]; then
    if [ "$rc" = 2 ]; then say "$t: branch $branch does not exist on GitHub: nothing to do"; return 0; fi
    echo "$(now) $out" >"$STATE/last-check-error"
    say "$t: cannot read $REMOTE ($out)"
    return 1
  fi
  sha=$(printf '%s\n' "$out" | awk 'NR==1{print $1}')
  [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || { note "$t: unexpected ls-remote output: $out"; return 1; }

  if [ ! -f "$STATE/$t.handled" ]; then
    echo "$sha" >"$STATE/$t.handled"
    note "$t: first sight of $branch at $sha: recorded as baseline, NOT deployed (the next merge deploys)"
    return 0
  fi
  handled=$(cat "$STATE/$t.handled")
  if [ "$sha" = "$handled" ]; then say "$t: $branch still at ${sha:0:7}: nothing to do"; return 0; fi

  ts=$(date +%Y%m%d-%H%M)
  dir="$REL_ROOT/60online-rel-$ts-${sha:0:7}"
  [ -e "$dir" ] && dir="$dir-$(date +%S)-$$"
  log="$LOGS/$(date +%Y%m%d-%H%M%S)-$t.log"
  started=$(now)
  # Mark as handled BEFORE running: whatever happens next, this SHA is never run a second time.
  echo "$sha" >"$STATE/$t.handled"
  echo "$sha $dir $log $started" >"$STATE/$t.inprogress"
  note "$t: new commit $sha on $branch: release.sh $mode in $dir (log $log)"

  rc=0
  {
    echo "== $(now) target=$t branch=$branch sha=$sha mode=$mode checkout=$dir dry_run=$DRY"
    if checkout "$sha" "$dir"; then
      if [ "$DRY" = 1 ]; then
        echo "DRY RUN: would run: cd $dir && GIT_SHA=$sha bash deploy/release.sh $mode"
      else
        (cd "$dir" && GIT_SHA="$sha" timeout --signal=TERM "$RELEASE_TIMEOUT" bash deploy/release.sh "$mode") || rc=$?
      fi
    else
      rc=90
    fi
    echo "== $(now) exit code $rc"
  } >>"$log" 2>&1 || rc=91

  if [ "$rc" = 0 ]; then
    result=ok; detail="deployed"
    echo "$sha" >"$STATE/$t.ok"
  else
    result=failed; detail="exit $rc; see log"
    echo "$sha" >>"$STATE/$t.failed"
  fi
  write_status "$t" "$sha" "$result" "$started" "$(now)" "$dir" "$log" "$detail"
  mv -f "$STATE/$t.inprogress" "$STATE/$t.inprogress.done-$(date +%Y%m%d-%H%M%S)"
  note "$t: $sha -> $result ($detail)"
}

errs=0
for t in $TARGETS; do handle "$t" || errs=$((errs + 1)); done
echo "$(now) targets-with-errors=$errs" >"$STATE/last-check"
# Always exit 0 so the timer keeps its 3-minute rhythm; problems are in agent.log, last.json and last-check-error.
exit 0
