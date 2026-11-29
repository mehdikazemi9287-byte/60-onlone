#!/usr/bin/env bash
# 60Online server console helper (2026-11-29).
# Why: the ArvanCloud web console (noVNC) drops SHIFT for symbols, so : | _ $ ? " ( ) { } < > & * % ~ ! @ # ^ +
# cannot be typed. Every action here is started with ONLY unshifted characters, e.g.:
#     bash /root/c/c.sh check
#     bash /root/c/c.sh inventory
#     bash /root/c/c.sh install d0c2924ce790ab390357b0ebec448134824492f9
#     bash /root/c/c.sh status
# Get it onto the server (no shifted characters; github.com is reachable, raw.githubusercontent.com is not):
#     mkdir -p /root/c
#     curl -fsSL -m 120 -o /root/c.tgz github.com/mehdikazemi9287-byte/60-onlone/archive/<COMMIT>.tar.gz
#     tar xzf /root/c.tgz -C /root/c --strip-components 1
#
# Owner's absolute rule: this tool deletes NOTHING. "inventory" only lists sizes so the owner can decide.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LIVE_DATA=/srv/60online/data
BACKUPS=/root/backups-60online

hr() { printf '%s\n' "------------------------------------------------------------"; }
sz() { du -sh "$1" 2>/dev/null | cut -f1; }

check() {
  hr; echo "time: $(date -Is)   host: $(hostname)"
  hr; echo "github.com:"
  if timeout 25 git ls-remote https://github.com/mehdikazemi9287-byte/60-onlone refs/heads/deploy/production >/tmp/c-ls 2>&1; then
    echo "  OK  deploy/production = $(cut -c1-12 /tmp/c-ls)"
  else
    echo "  FAIL"; sed 's/^/  /' /tmp/c-ls | head -5
  fi
  printf '  raw.githubusercontent.com: '; timeout 15 curl -s -o /dev/null -w '%{http_code}\n' https://raw.githubusercontent.com/ || echo "blocked/timeout"
  printf '  pypi.org: '; timeout 15 curl -s -o /dev/null -w '%{http_code}\n' https://pypi.org/simple/flask/ || echo "blocked/timeout"
  printf '  registry.npmjs.org: '; timeout 15 curl -s -o /dev/null -w '%{http_code}\n' https://registry.npmjs.org/ || echo "blocked/timeout"
  hr; echo "disk:"; df -h / | sed 's/^/  /'
  hr; echo "memory:"; free -h | sed 's/^/  /'
  hr; echo "live site health:"
  curl -s -m 10 http://127.0.0.1:8000/api/v1/health; echo
  hr; echo "containers:"; docker ps --format '  {{.Names}}  {{.Image}}  {{.Status}}' 2>/dev/null
}

inventory() {
  echo "READ-ONLY inventory of what takes disk space. Nothing is deleted."
  hr; echo "disk:"; df -h / | sed 's/^/  /'
  hr; echo "LIVE database + media (never to be removed): $LIVE_DATA  $(sz "$LIVE_DATA")"
  ls -la "$LIVE_DATA" 2>/dev/null | sed 's/^/  /'
  hr; echo "backups in $BACKUPS  (total $(sz "$BACKUPS")):"
  if [ -d "$BACKUPS" ]; then
    for d in $(ls -1 "$BACKUPS" 2>/dev/null | sort); do
      printf '  %-28s %8s   %s\n' "$d" "$(sz "$BACKUPS/$d")" "$(stat -c %y "$BACKUPS/$d" 2>/dev/null | cut -c1-16)"
    done
  fi
  hr; echo "other backup-like files under /root /srv /opt /home (*.db *.sqlite *.bak *.tar *.tar.gz *.tgz *.zip *.sql, >1MB):"
  find /root /srv /opt /home -xdev -type f \( -name '*.db' -o -name '*.sqlite*' -o -name '*.bak*' -o -name '*.tar' \
       -o -name '*.tar.gz' -o -name '*.tgz' -o -name '*.zip' -o -name '*.sql' -o -name '*.sql.gz' \) -size +1M \
       -printf '  %10s  %TY-%Tm-%Td  %p\n' 2>/dev/null | sort -k3 | awk '{printf "  %8.1fMB  %s  %s\n", $1/1048576, $2, $3}'
  hr; echo "stage copies (/srv/60online-stage*):"
  for d in /srv/60online-stage*; do [ -e "$d" ] && printf '  %-48s %8s\n' "$d" "$(sz "$d")"; done
  hr; echo "code checkouts (/opt/*):"
  for d in /opt/*; do [ -d "$d" ] && printf '  %-48s %8s   %s\n' "$d" "$(sz "$d")" "$(stat -c %y "$d" | cut -c1-16)"; done
  hr; echo "docker:"; docker system df 2>/dev/null | sed 's/^/  /'
  echo "  images:"; docker images --format '    {{.Repository}}:{{.Tag}}  {{.Size}}  {{.CreatedSince}}' 2>/dev/null
  echo "  running containers use:"; docker ps --format '    {{.Image}}' 2>/dev/null | sort -u
  hr; echo "logs:"; printf '  /var/log %s   journal: ' "$(sz /var/log)"; journalctl --disk-usage 2>/dev/null | sed 's/.*take up //'
  hr; echo "biggest directories on / (top 15):"
  du -xh --max-depth 3 / 2>/dev/null | sort -rh | head -15 | sed 's/^/  /'
  hr; echo "Nothing was changed. Send this output; deletion happens only for items the owner approves by name."
}

install() {
  local sha="${1:-}"
  [ -n "$sha" ] || { echo "usage: bash c.sh install <40-char commit>"; exit 2; }
  local f="$ROOT/deploy/autodeploy/install.sh"
  [ -f "$f" ] || { echo "!! $f not found"; exit 1; }
  echo "running $f $sha"
  bash "$f" "$sha"
}

status() {
  systemctl status 60online-autodeploy.timer --no-pager 2>/dev/null | head -12
  hr; echo "last runs:"; ls -1t /var/log/60online-autodeploy 2>/dev/null | head -5 | sed 's/^/  /'
  [ -f /var/lib/60online-autodeploy/last.json ] && { hr; cat /var/lib/60online-autodeploy/last.json; echo; }
  hr; echo "health:"; curl -s -m 10 http://127.0.0.1:8000/api/v1/health; echo
}

case "${1:-help}" in
  check) check ;;
  inventory) inventory ;;
  install) shift; install "$@" ;;
  status) status ;;
  *) sed -n '2,15p' "$0" ;;
esac
