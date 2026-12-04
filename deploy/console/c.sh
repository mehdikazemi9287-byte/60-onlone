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
# Owner's rule: nothing is deleted, except "cleanup-approved", which removes ONLY the items the owner approved by
# name on 2026-11-29 (build cache, image tags of 2026-11-18/18b/19, journal older than 14 days).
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


cleanup_approved() {
  # Owner approval 2026-11-29 (chat, by name): Docker build cache, the old image tags of 2026-11-18/18b/19, and
  # system journal older than 14 days. Live images (panels-20261128), rollback points (prev-20261121, prev-20261122,
  # before-panels-20261128), databases, backups and code folders are NOT touched.
  echo "before:"; df -h / | tail -1
  docker builder prune -af 2>&1 | tail -2
  for t in prev-20261118 prev-20261118b prev-20261119; do
    for r in sixty-backend sixty-frontend; do
      docker image inspect "$r:$t" >/dev/null 2>&1 && docker rmi "$r:$t" 2>&1 | tail -1
    done
  done
  journalctl --vacuum-time=14d 2>&1 | tail -1
  echo "after:"; df -h / | tail -1
  echo "kept images:"; docker images --format '  {{.Repository}}:{{.Tag}}  {{.Size}}'
}

cleanup_20261203() {
  # Owner approval 2026-12-03 ~17:50 Berlin (chat, by name, after the read-only inventory): (1) old 60online image
  # tags (rollback points before today's release), (2) old release checkouts /opt/60online-rel-* except the two
  # newest, (3) Claude's download archives in /root/v and /root/v2. KEPT: :latest, sixtystage, prev-20261203-105152
  # (today's rollback point), panels-20261128 (running), vambi-*, postgres, any folder a running container uses,
  # /srv/60online/data (live DB), /root/backups-60online, /opt/60online, /opt/60online-new, the Vambi tool itself.
  echo "before:"; df -h / | tail -1
  for t in prev-20261203-103811 prev-20261202-195416 prev-20261202-194655 prev-20261201-044559 \
           prev-20261130-174614 prev-20261130-160942 prev-20261130-132832 prev-20261121 prev-20261122 before-panels-20261128; do
    for r in sixty-backend sixty-frontend; do
      docker image inspect "$r:$t" >/dev/null 2>&1 && { docker rmi "$r:$t" >/dev/null 2>&1 && echo "  untagged $r:$t" || echo "  kept $r:$t (in use)"; }
    done
  done
  docker image prune -f 2>&1 | tail -1   # only layers no tag points to any more
  inuse=$(docker ps -q | xargs -r docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' 2>/dev/null | sort -u)
  keep=$(ls -1dt /opt/60online-rel-* 2>/dev/null | head -n 2)
  for d in $(ls -1dt /opt/60online-rel-* 2>/dev/null); do
    if echo "$keep" | grep -qx "$d" || echo "$inuse" | grep -qx "$d"; then echo "  kept $d"; else rm -rf "$d" && echo "  removed $d"; fi
  done
  for f in /root/v/*.tar.gz /root/v2/*.tar.gz; do [ -f "$f" ] && rm -f "$f" && echo "  removed $f"; done
  echo "after:"; df -h / | tail -1
}

KEY=/root/.ssh/github-60online-capture
capture_key() {
  # Deploy key for repository 60-onlone only (owner approval 2026-11-29; to be removed when the site goes official).
  mkdir -p /root/.ssh && chmod 700 /root/.ssh
  [ -f "$KEY" ] || ssh-keygen -q -t ed25519 -N "" -C "60online-prod-capture" -f "$KEY"
  echo "public key, in groups of 8 (type it without spaces):"
  awk '{print $1}' "$KEY.pub"
  awk '{print $2}' "$KEY.pub" | fold -w 8 | paste -sd ' '
  echo "fingerprint:"; ssh-keygen -lf "$KEY.pub"
}

snapshot_one() {  # $1 source dir  $2 branch name  $3 message
  local src="$1" br="$2" msg="$3" w
  [ -d "$src" ] || { echo "skip $src (missing)"; return 0; }
  w=/root/capture-$(basename "$src")-$(date +%Y%m%d%H%M%S)
  git clone -q --depth 1 -b release/2026-11-22 https://github.com/mehdikazemi9287-byte/60-onlone "$w" || return 1
  tar -C "$src" --exclude=.git --exclude=node_modules --exclude=.next --exclude=__pycache__ --exclude='*.db' \
      --exclude='*.db-*' --exclude=secrets --exclude='.env' --exclude='.env.*' --exclude='*.pem' --exclude='*.key' \
      --exclude='data' --exclude='.compose-*.yml' -cf - . | tar -C "$w" -xf -
  git -C "$w" checkout -q -b "$br"
  git -C "$w" add -A
  git -C "$w" -c user.name="60online-prod" -c user.email="noreply@60online.ir" commit -q -m "$msg" || echo "(no changes vs release/2026-11-22)"
  echo "changed files vs release/2026-11-22: $(git -C "$w" diff --name-only HEAD~1 HEAD 2>/dev/null | wc -l)"
  GIT_SSH_COMMAND="ssh -i $KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new" \
    git -C "$w" push -q git@github.com:mehdikazemi9287-byte/60-onlone.git "$br" && echo "pushed $br"
  echo "working copy kept at $w"
}

capture() {
  [ -f "$KEY" ] || { echo "run: bash c.sh capture-key  (then add the key in GitHub)"; exit 1; }
  local ts; ts=$(date +%Y%m%d-%H%M)
  snapshot_one /opt/60online-rel-20261128-panels "server-snapshot/live-panels-20261128-$ts" \
    "server snapshot: /opt/60online-rel-20261128-panels (code LIVE on 60online.ir since 2026-11-28), overlaid on release/2026-11-22; secrets/env/db/node_modules excluded; files removed in the snapshot are not reflected"
  snapshot_one /opt/60online-new "server-snapshot/opt-60online-new-$ts" \
    "server snapshot: /opt/60online-new working tree (uncommitted edits on the server), overlaid on release/2026-11-22; secrets/env/db/node_modules excluded"
}

capture_removed() {
  # Record files that exist in release/2026-11-22 but NOT in the live folder (moved/removed in the live version),
  # as a second commit on the live snapshot branch. Only the snapshot branch changes; nothing on the server is touched.
  [ -f "$KEY" ] || { echo "no key"; exit 1; }
  local src=/opt/60online-rel-20261128-panels w br n
  w=$(ls -d /root/capture-60online-rel-20261128-panels-* 2>/dev/null | sort | tail -1)
  [ -n "$w" ] || { echo "run capture first"; exit 1; }
  br=$(git -C "$w" rev-parse --abbrev-ref HEAD)
  git -C "$w" ls-files | while read -r f; do
    case "$f" in */data/*|data/*|*.db|deploy/.compose-*) continue ;; esac
    [ -e "$src/$f" ] || printf '%s\n' "$f"
  done > /root/live-missing-files.txt
  n=$(wc -l < /root/live-missing-files.txt)
  echo "files in release/2026-11-22 that the live folder does not have: $n"
  head -60 /root/live-missing-files.txt
  [ "$n" -gt 0 ] || return 0
  git -C "$w" rm -q --pathspec-from-file=/root/live-missing-files.txt
  git -C "$w" -c user.name="60online-prod" -c user.email="noreply@60online.ir" commit -q -m "server snapshot: files absent from the live folder /opt/60online-rel-20261128-panels ($n), so this branch equals the live code"
  GIT_SSH_COMMAND="ssh -i $KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new" \
    git -C "$w" push -q git@github.com:mehdikazemi9287-byte/60-onlone.git "$br" && echo "pushed $br"
}

capture_images() {  # copy (not move) the 792 catalog photos from the legacy folder to a GitHub branch; server untouched
  [ -f "$KEY" ] || { echo "no key"; exit 1; }
  local src=/opt/60online/frontend/public/images/catalog w=/root/capture-catalog-images br
  br="server-snapshot/catalog-images-$(date +%Y%m%d-%H%M)"
  echo "source: $src  files: $(ls "$src" | wc -l)  size: $(du -sh "$src" | cut -f1)"
  [ -e "$w" ] && mv "$w" "$w.old-$(date +%s)"
  mkdir -p "$w/frontend/public/images/catalog" && cp -p "$src"/* "$w/frontend/public/images/catalog/"
  git -C "$w" init -q -b "$br"
  git -C "$w" add -A
  git -C "$w" -c user.name="60online-prod" -c user.email="noreply@60online.ir" commit -q -m "server snapshot: catalog photos from /opt/60online/frontend/public/images/catalog (copied, nothing removed on the server)"
  GIT_SSH_COMMAND="ssh -i $KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new" \
    git -C "$w" push -q git@github.com:mehdikazemi9287-byte/60-onlone.git "$br" && echo "pushed $br"
}

diag() {  # READ-ONLY: why do static chunks fail through the CDN? (2026-11-30)
  hr; echo "nginx site:"; sed 's/^/  /' /etc/nginx/sites-available/60online 2>/dev/null | grep -v '^\s*#' | grep -v '^\s*$'
  hr; echo "chunks referenced by the live homepage: direct :3000 / via nginx :80"
  curl -s -m 20 http://127.0.0.1:3000/ >/tmp/c-home.html
  grep -o '/_next/static/[^"]*\.js' /tmp/c-home.html | sort -u >/tmp/c-chunks
  while read -r u; do
    a=$(curl -s -o /tmp/c-a -m 20 -w '%{http_code} %{size_download}' "http://127.0.0.1:3000$u")
    b=$(curl -s -o /tmp/c-b -m 20 -w '%{http_code} %{size_download}' -H 'Host: 60online.ir' "http://127.0.0.1$u")
    printf '  %-60s 3000=[%s] nginx=[%s]\n' "$u" "$a" "$b"
  done </tmp/c-chunks
  hr; echo "nginx error log (last 15):"; tail -n 15 /var/log/nginx/error.log 2>/dev/null | cut -c1-220
  hr; echo "frontend log (last 15):"; docker logs --tail 15 sixty-frontend-1 2>&1 | cut -c1-220
}

images() {  # READ-ONLY: where are the catalog photos? (2026-11-30)
  hr; echo "catalog image files (count) per place:"
  for img in $(docker images --format '{{.Repository}}:{{.Tag}}' | grep sixty-frontend | sort -u); do
    printf '  image %-40s %s\n' "$img" "$(docker run --rm --entrypoint sh "$img" -c 'ls /app/public/images/catalog 2>/dev/null | wc -l' 2>/dev/null)"
  done
  for d in /opt/*/frontend/public/images/catalog /srv/60online/data/*catalog* /srv/60online/data/*/catalog*; do
    [ -e "$d" ] && printf '  dir   %-60s %s\n' "$d" "$(ls "$d" | wc -l)"
  done
  hr; echo "DB image_url values (live DB, read-only):"
  db=$(ls /srv/60online/data/*.db 2>/dev/null | head -1); echo "  db: $db"
  [ -n "$db" ] && python3 - "$db" <<'PY'
import sqlite3, sys, collections
c = sqlite3.connect("file:" + sys.argv[1] + "?mode=ro", uri=True)
for t in ("products", "product_images", "product_families"):
    try:
        cols = [r[1] for r in c.execute(f"PRAGMA table_info({t})")]
    except Exception:
        continue
    for col in cols:
        if "image" in col:
            rows = [r[0] for r in c.execute(f"SELECT {col} FROM {t} WHERE {col} IS NOT NULL AND {col} != ''")]
            pre = collections.Counter("/".join(x.split("/")[:3]) for x in rows)
            print(f"  {t}.{col}: {len(rows)} values; prefixes {dict(pre.most_common(4))}")
PY
}

case "${1:-help}" in
  check) check ;;
  diag) diag ;;
  images) images ;;
  capture-images) capture_images ;;
  inventory) inventory ;;
  install) shift; install "$@" ;;
  status) status ;;
  cleanup-approved) cleanup_approved ;;
  cleanup-20261203) cleanup_20261203 ;;
  capture-key) capture_key ;;
  capture) capture ;;
  capture-removed) capture_removed ;;
  *) sed -n '2,15p' "$0" ;;
esac
