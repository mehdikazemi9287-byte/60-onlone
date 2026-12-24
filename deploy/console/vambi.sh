#!/usr/bin/env bash
# Vambi one-time server setup on 60online-prod (2026-12-03). Typed in the ArvanCloud web console, which drops
# SHIFT for symbols, so every action starts with ONLY unshifted characters:
#     bash /root/v/deploy/console/vambi.sh key      # 1. make the read-only GitHub deploy key, print it (hex) + fingerprint
#     bash /root/v/deploy/console/vambi.sh go       # 2. after the key is added on GitHub: feed token, Vambi stack, nginx, auto-deploy
#     bash /root/v/deploy/console/vambi.sh status   # read-only
# Get it onto the server (github.com is reachable, raw.githubusercontent.com is not):
#     mkdir -p /root/v
#     cd /root/v
#     wget -q github.com/mehdikazemi9287-byte/60-onlone/archive/<COMMIT>.tar.gz
#     tar xzf <COMMIT>.tar.gz --strip-components 1
#
# What "go" does (owner decisions V-D5: same server, separate containers; D-2026-11-29-1: releases only through
# GitHub; absolute rule: nothing is deleted — every changed file is first copied to *.bak-<time>):
#   a. VAMBI_FEED_TOKEN made ON this server (never leaves it) -> /opt/60online/secrets/backend.env, live 60online
#      backend container recreated so it reads it (a few seconds), feed checked.
#   b. Vambi code from the PRIVATE repo (deploy key, read-only) branch deploy/production -> /opt/vambi-rel-<ts>-<sha7>,
#      secrets in /opt/vambi/secrets/vambi.env (600), stack "vambi" (db, migrate, api :8300, worker, web :3300) on 127.0.0.1.
#   c. nginx site vambi.ir / www.vambi.ir -> 127.0.0.1:3300 (new file only; "nginx -t" must pass or it is set aside).
#   d. vambi-autodeploy.timer: every 3 min reads deploy/production; a new commit is released (pull model, like 60online).
#   e. first ingest from 60online + readiness report.
set -uo pipefail

REPO_SSH="git@github.com:mehdikazemi9287-byte/vambi.git"
KEY=/root/.ssh/vambi_deploy
SSHCMD="ssh -i $KEY -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o Port=443 -o HostName=ssh.github.com"
SIXTY_ENV=/opt/60online/secrets/backend.env
VDIR=/opt/vambi
VENV=$VDIR/secrets/vambi.env
STATE=/var/lib/vambi-autodeploy
LOGS=/var/log/vambi-autodeploy
TS=$(date +%Y%m%d-%H%M%S)

hr() { printf '%s\n' "------------------------------------------------------------"; }
die() { echo "!! $*"; exit 1; }
rnd() { python3 -c "import secrets;print(secrets.token_hex($1))"; }
backup() { [ -f "$1" ] && cp -p "$1" "$1.bak-$TS" && echo "  backup: $1.bak-$TS"; return 0; }
setvar() {  # $1=file $2=name $3=value : replace "NAME=..." or append; value never printed
  python3 - "$1" "$2" "$3" <<'PY'
import sys, re
p, k, v = sys.argv[1:4]
try: s = open(p).read()
except FileNotFoundError: s = ""
line = f"{k}={v}"
if re.search(rf"^{re.escape(k)}=.*$", s, flags=re.M):
    s = re.sub(rf"^{re.escape(k)}=.*$", line, s, count=1, flags=re.M)
else:
    s = s + ("" if s.endswith("\n") or not s else "\n") + line + "\n"
open(p, "w").write(s)
PY
}
getvar() { [ -f "$1" ] && grep -E "^$2=" "$1" | tail -n 1 | cut -d= -f2- || true; }

key() {
  mkdir -p /root/.ssh && chmod 700 /root/.ssh
  if [ ! -f "$KEY" ]; then ssh-keygen -q -t ed25519 -N '' -C "vambi-deploy@60online-prod" -f "$KEY" && echo "  new key made"; else echo "  key already exists (kept)"; fi
  hr; echo "PUBLIC key (safe to show). Hex of the 32 key bytes, 4 groups of 16:"
  python3 - "$KEY.pub" <<'PY'
import base64, sys
b = base64.b64decode(open(sys.argv[1]).read().split()[1])
h = b[-32:].hex()
for i in range(0, 64, 16): print("   ", h[i:i+16])
PY
  hr; echo "fingerprint:"; ssh-keygen -lf "$KEY.pub" | awk '{print "   ", $2}'
  hr; echo "Next: Claude adds this key to GitHub (vambi, read-only), then run:  bash /root/v/deploy/console/vambi.sh go"
}

feed_token() {
  hr; echo "== a. 60online feed token"
  [ -f "$SIXTY_ENV" ] || die "$SIXTY_ENV missing"
  T=$(getvar "$SIXTY_ENV" VAMBI_FEED_TOKEN)
  if [ ${#T} -ge 32 ]; then echo "  token already set (kept)"; else
    backup "$SIXTY_ENV"; T=$(rnd 32); setvar "$SIXTY_ENV" VAMBI_FEED_TOKEN "$T"; chmod 600 "$SIXTY_ENV"; echo "  token set"
    id=$(docker ps --filter publish=8000 --format '{{.ID}}' | head -n 1)
    [ -n "$id" ] || die "no container publishes :8000 (live 60online backend)"
    proj=$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project" }}' "$id")
    files=$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.config_files" }}' "$id")
    svc=$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.service" }}' "$id")
    wd=$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.project.working_dir" }}' "$id")
    args=""; IFS=, read -ra FS <<<"$files"; for f in "${FS[@]}"; do args="$args -f $f"; done
    echo "  recreating live backend ($proj/$svc) so it reads the token"
    (cd "$wd" && docker compose -p "$proj" $args up -d --no-deps --force-recreate "$svc") || die "backend recreate failed"
    for _ in $(seq 1 60); do curl -s -m 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:8000/api/v1/health | grep -q 200 && break; sleep 2; done
  fi
  c=$(curl -s -m 20 -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $T" "http://127.0.0.1:8000/api/v1/feeds/vambi/products?limit=1")
  echo "  feed check: HTTP $c (200 = on)"
}

checkout() {  # $1=sha $2=dir
  mkdir -p "$2" && git -C "$2" init -q && git -C "$2" remote add origin "$REPO_SSH" 2>/dev/null
  GIT_SSH_COMMAND="$SSHCMD" git -C "$2" fetch -q --depth 1 origin "$1" && git -C "$2" -c advice.detachedHead=false checkout -q --detach FETCH_HEAD
}

vambi_env() {
  hr; echo "== b. Vambi secrets ($VENV)"
  mkdir -p "$VDIR/secrets" && chmod 700 "$VDIR/secrets"
  [ -f "$VENV" ] && backup "$VENV"
  touch "$VENV"; chmod 600 "$VENV"
  [ -n "$(getvar "$VENV" POSTGRES_PASSWORD)" ] || setvar "$VENV" POSTGRES_PASSWORD "$(rnd 24)"
  [ -n "$(getvar "$VENV" VAMBI_SECRET_KEY)" ] || setvar "$VENV" VAMBI_SECRET_KEY "$(rnd 32)"
  [ -n "$(getvar "$VENV" APP_ENV)" ] || setvar "$VENV" APP_ENV staging   # production once Kavenegar keys exist
  [ -n "$(getvar "$VENV" SMS_PROVIDER)" ] || setvar "$VENV" SMS_PROVIDER mock
  for kv in VAMBI_PUBLIC_ORIGIN=https://vambi.ir VAMBI_PRICE_VISIBILITY=public SIXTY_INGEST_MODE=feed \
            VAMBI_TRUSTED_PROXIES=1 VAMBI_MIN_SELLERS=1 VAMBI_MIN_COMPARABLE=1 NEXT_PUBLIC_MAIN_SITE=https://60online.ir \
            NEXT_PUBLIC_SITE_URL=https://vambi.ir; do
    [ -n "$(getvar "$VENV" "${kv%%=*}")" ] || setvar "$VENV" "${kv%%=*}" "${kv#*=}"
  done
  setvar "$VENV" SIXTY_FEED_TOKEN "$(getvar "$SIXTY_ENV" VAMBI_FEED_TOKEN)"
  echo "  ok (values not shown)"
}

agent_install() {
  hr; echo "== d. auto-deploy (vambi-autodeploy.timer, every 3 min, branch deploy/production)"
  mkdir -p "$STATE" "$LOGS" && chmod 700 "$STATE" "$LOGS"
  SELF="$(cd "$(dirname "$0")" && pwd)/vambi.sh"
  [ -f /usr/local/sbin/vambi-autodeploy ] && backup /usr/local/sbin/vambi-autodeploy
  install -m 0755 "$SELF" /usr/local/sbin/vambi-autodeploy
  cat >/etc/systemd/system/vambi-autodeploy.service <<'U'
[Unit]
Description=Vambi auto-deploy: release new commits of deploy/production (pull model)
After=network-online.target docker.service
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/vambi-autodeploy tick
U
  cat >/etc/systemd/system/vambi-autodeploy.timer <<'U'
[Unit]
Description=Vambi auto-deploy check every 3 minutes
[Timer]
OnBootSec=2min
OnUnitActiveSec=3min
[Install]
WantedBy=timers.target
U
  systemctl daemon-reload && systemctl enable --now vambi-autodeploy.timer && echo "  timer on"
}

release() {  # $1=sha : checkout + deploy/release.sh of the Vambi repo
  local sha="$1" dir="/opt/vambi-rel-$(date +%Y%m%d-%H%M)-${1:0:7}" log="$LOGS/$(date +%Y%m%d-%H%M%S).log"
  [ -e "$dir" ] && dir="$dir-$$"
  echo "$sha" >"$STATE/handled"
  { echo "== $(date -Is) sha=$sha dir=$dir"
    checkout "$sha" "$dir" && VAMBI_ENV_FILE="$VENV" bash "$dir/deploy/release.sh"
    echo "== exit $?"; } >>"$log" 2>&1
  if grep -q '^== exit 0$' "$log"; then echo "$sha" >"$STATE/ok"; echo "$dir" >"$STATE/current"; r=ok; else r=failed; fi
  printf '%s\t%s\t%s\t%s\n' "$(date -Is)" "$sha" "$r" "$log" >>"$STATE/history.tsv"
  echo "  release ${sha:0:7}: $r  (log $log)"; tail -n 25 "$log" | sed 's/^/    /'
  [ "$r" = ok ]
}

remote_sha() { GIT_SSH_COMMAND="$SSHCMD" timeout 60 git ls-remote "$REPO_SSH" refs/heads/deploy/production | awk 'NR==1{print $1}'; }

tick() {  # run by the timer
  exec 9>/run/lock/vambi-autodeploy.lock; flock -n 9 || exit 0
  sha=$(remote_sha) || exit 0
  [[ "$sha" =~ ^[0-9a-f]{40}$ ]] || exit 0
  [ "$sha" = "$(cat "$STATE/handled" 2>/dev/null)" ] && exit 0
  release "$sha" >>"$LOGS/agent.log" 2>&1 || true
  exit 0
}

nginx_site() {
  hr; echo "== c. nginx: vambi.ir -> 127.0.0.1:3300"
  [ -d /etc/nginx/sites-available ] || { echo "  nginx not found: skipped"; return 0; }
  F=/etc/nginx/sites-available/vambi
  [ -f "$F" ] && backup "$F"
  cat >"$F" <<'N'
# Vambi (added by deploy/console/vambi.sh). TLS: run certbot once DNS of vambi.ir points here.
server {
    listen 80;
    listen [::]:80;
    server_name vambi.ir www.vambi.ir;
    client_max_body_size 5m;
    location / {
        proxy_pass http://127.0.0.1:3300;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
N
  ln -sf "$F" /etc/nginx/sites-enabled/vambi
  if nginx -t 2>/tmp/vambi-nginx-t; then systemctl reload nginx && echo "  nginx ok"; else
    mv /etc/nginx/sites-enabled/vambi "/root/vambi-nginx-disabled-$TS"; echo "  nginx -t failed: Vambi site set aside (not deleted)"; cat /tmp/vambi-nginx-t; fi
}

go() {
  [ "$(id -u)" = 0 ] || die "run as root"
  [ -f "$KEY" ] || die "run first: bash /root/v/deploy/console/vambi.sh key"
  hr; echo "== GitHub access with the deploy key"
  sha=$(remote_sha) || true
  [[ "${sha:-}" =~ ^[0-9a-f]{40}$ ]] || die "cannot read the vambi repo (key not added on GitHub yet, or ssh.github.com:443 blocked)"
  echo "  OK  deploy/production = ${sha:0:12}"
  mkdir -p "$STATE" "$LOGS" && chmod 700 "$STATE" "$LOGS"
  feed_token
  vambi_env
  hr; echo "== b2. first release (build may take several minutes)"
  release "$sha" || echo "  !! first release failed: see the log above; the timer retries only on a NEW commit"
  nginx_site
  agent_install
  hr; echo "== e. first ingest + readiness"
  C="docker compose -p vambi --env-file $VENV -f $(cat "$STATE/current" 2>/dev/null)/deploy/docker-compose.server.yml"
  $C exec -T api python -m app.ingest | tail -n 15
  $C exec -T api python -m app.readiness | tail -n 15
  status
}

status() {
  hr; echo "Vambi status $(date -Is)"
  echo "  deploy/production handled: $(cut -c1-12 "$STATE/handled" 2>/dev/null)  ok: $(cut -c1-12 "$STATE/ok" 2>/dev/null)"
  echo "  current: $(cat "$STATE/current" 2>/dev/null)"
  printf '  api :8300 ready: '; curl -s -m 10 -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8300/api/v1/health/ready
  printf '  web :3300 /: '; curl -s -m 10 -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3300/
  printf '  nginx vambi.ir: '; curl -s -m 10 -o /dev/null -w '%{http_code}\n' -H 'Host: vambi.ir' http://127.0.0.1/
  systemctl --no-pager list-timers vambi-autodeploy.timer 2>/dev/null | sed -n 2p | sed 's/^/  /'
  docker ps --filter label=com.docker.compose.project=vambi --format '  {{.Names}}  {{.Status}}'
}

case "${1:-}" in
  key) key ;; go) go ;; status) status ;; tick) tick ;;
  *) echo "usage: bash $0 key | go | status" ;;
esac
