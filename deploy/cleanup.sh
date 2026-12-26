#!/usr/bin/env bash
# Frees disk on 60online-prod (owner request 2026-12-26). Runs from release.sh after a successful live switch.
# Removes ONLY what is listed here, everything else stays. Never touches: the live data (/srv/60online), the backups
# (/root/backups-60online), secrets, vambi, vandapay, running containers, images in use.
#   1. older test copies of the database: $STAGE/data.prev-* and $PGTEST/<time>, the newest KEEP of each stay
#   2. two old code downloads, both in GitHub: /root/c (30 Nov) and /root/v (3 Dec), only if they still look like them
#   3. Docker build cache not used for 24 hours (rebuilt by the next release)
#   cleanup.sh --list   shows what would go, removes nothing
set -uo pipefail
STAGE="${STAGE_ROOT:-/srv/60online-stage}"; PGTEST="${PGTEST_ROOT:-/srv/60online-pgtest}"; HOMEDIR="${CLEAN_HOME:-/root}"
KEEP=2; LIST=0; [ "${1:-}" = --list ] && LIST=1
drop() {  # $1 = one real folder (no link), checked by the caller's pattern
  [ -d "$1" ] && [ ! -L "$1" ] || return 0
  if mountpoint -q "$1" || docker ps -q 2>/dev/null | xargs -r docker inspect --format '{{range .Mounts}}{{.Source}}{{"\n"}}{{end}}' 2>/dev/null | grep -qE "^$1(/|$)"; then
    echo "  in use, kept: $1"; return 0; fi
  echo "  $([ "$LIST" = 1 ] && echo would remove || echo removed): $1 ($(du -sh "$1" 2>/dev/null | cut -f1))"
  [ "$LIST" = 1 ] || rm -rf --one-file-system -- "$1"
}
echo "== cleanup, free before: $(df -h / | awk 'NR==2{print $4}')"
for d in $(ls -1d "$STAGE"/data.prev-[0-9]* 2>/dev/null | sort -r | tail -n +$((KEEP+1))); do drop "$d"; done
for d in $(ls -1d "$PGTEST"/20[0-9]*-[0-9]* 2>/dev/null | sort -r | tail -n +$((KEEP+1))); do drop "$d"; done
for d in "$HOMEDIR/c" "$HOMEDIR/v"; do
  [ -f "$d/release-manifest.json" ] && [ -f "$d/AGENTS.md" ] && [ -d "$d/backend" ] && [ ! -e "$d/.git" ] && drop "$d"
done
if [ "$LIST" = 1 ]; then docker system df 2>/dev/null | grep -i 'build cache' || true
else docker builder prune -f --filter until=24h 2>/dev/null | tail -n 1; fi
echo "== cleanup done, free after: $(df -h / | awk 'NR==2{print $4}')"
exit 0
