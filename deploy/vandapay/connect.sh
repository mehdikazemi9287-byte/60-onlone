#!/usr/bin/env bash
# Owner's VandaPay TEST gateway on the live 60online server (owner approval 2026-12-23, docs/approvals/).
#   connect.sh        called by release.sh between the stage checks and the live switch; safe to run again
#   connect.sh off    writes VANDAPAY_ENABLED=0 (takes effect at the next backend restart)
# Opens sealed.b64 (test key + webhook secret, encrypted to THIS server's SSH host key) and appends VANDAPAY_* to
# backend.env after a backup. Only a sk_test_ key is accepted, only full admins (users.role='admin') see the gateway,
# and VANDAPAY_SANDBOX_ONLY=1 means no order and no ledger entry. Secrets are never printed.
# Any failure leaves backend.env exactly as it was.
set -Eeuo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ENV_FILE="${ENV_FILE:-/opt/60online/secrets/backend.env}"
DB="${DB:-/srv/60online/data/60online.db}"
HOST_KEY="${HOST_KEY:-/etc/ssh/ssh_host_rsa_key}"
API="${API:-https://95.38.177.119/api/v1}"
SEALED="${SEALED:-$HERE/sealed.b64}"
CA="${CA:-$HERE/../../backend/app/adapters/payment/certs/vandapay-trial-ca.crt}"
umask 077
stop() { echo "  vandapay: $* (backend.env NOT changed)"; exit 1; }
[ -f "$ENV_FILE" ] || stop "$ENV_FILE not found"

W=$(mktemp -d "$( [ -d /dev/shm ] && echo /dev/shm || echo /tmp )/vp.XXXXXX")
trap 'rm -rf "$W"' EXIT   # only our own temporary folder

save() {  # $1=new content file: backup, then replace content in place (owner and mode stay)
  local bk; bk="$ENV_FILE.bak-vandapay-$(date +%Y%m%d-%H%M%S)-$$"
  cp -p "$ENV_FILE" "$bk"; cat "$1" >"$ENV_FILE"; echo "  vandapay: backup $bk"
}

if [ "${1:-}" = off ]; then
  { grep -v '^VANDAPAY_ENABLED=' "$ENV_FILE" || true; } >"$W/env"
  [ -z "$(tail -c1 "$W/env")" ] || echo >>"$W/env"
  echo "VANDAPAY_ENABLED=0" >>"$W/env"; save "$W/env"; echo "  vandapay: off at the next restart"; exit 0
fi
if grep -q '^VANDAPAY_' "$ENV_FILE"; then echo "  vandapay: already configured, left as it is"; exit 0; fi

code=$(curl -s -m 20 --cacert "$CA" -o /dev/null -w '%{http_code}' "$API/health/live" || true)
[ "$code" = 200 ] || stop "VandaPay not reachable with verified TLS (HTTP $code)"

cp "$HOST_KEY" "$W/k"; ssh-keygen -q -p -N '' -P '' -m PEM -f "$W/k" >/dev/null 2>&1 || stop "host key not readable"
base64 -d "$SEALED" >"$W/s"
openssl pkeyutl -decrypt -inkey "$W/k" -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 \
  -in "$W/s" -out "$W/j" 2>/dev/null || stop "sealed key does not open with this server's host key"

ENV_FILE="$ENV_FILE" DB="$DB" API="$API" CA="$CA" W="$W" python3 - <<'PY' || stop "not configured"
import json, os, re, sqlite3, ssl, sys, urllib.error, urllib.request
e = os.environ
j = json.load(open(e["W"] + "/j"))
key, hook = j["k"], j["w"]
if not re.fullmatch(r"sk_test_[A-Za-z0-9_\-]+", key) or not re.fullmatch(r"[A-Za-z0-9_\-+/=.]{16,}", hook):
    sys.exit("  vandapay: unexpected key format")
c = sqlite3.connect(f"file:{e['DB']}?mode=ro", uri=True)
ids = [str(r[0]) for r in c.execute("SELECT id FROM users WHERE role='admin' AND is_active=1 ORDER BY id")]
if not ids:
    sys.exit("  vandapay: no full admin account")
# prove the key works before anything is written: an unknown intent must be 404, not 401/403
req = urllib.request.Request(e["API"] + "/payment_intents/pi_none", headers={"Authorization": "Bearer " + key})
try:
    st = urllib.request.urlopen(req, timeout=20, context=ssl.create_default_context(cafile=e["CA"])).status
except urllib.error.HTTPError as x:
    st = x.code
if st != 404:
    sys.exit(f"  vandapay: key check answered HTTP {st}, expected 404")
old = open(e["ENV_FILE"], encoding="utf-8").read()
new = old + ("" if old.endswith("\n") or not old else "\n") + "\n".join([
    f"VANDAPAY_SECRET_KEY={key}", f"VANDAPAY_WEBHOOK_SECRET={hook}", f"VANDAPAY_API_BASE={e['API']}",
    "VANDAPAY_TRIAL_CA=1", "VANDAPAY_SANDBOX_ONLY=1", f"VANDAPAY_TEST_USER_IDS={','.join(ids)}"]) + "\n"
open(e["W"] + "/env", "w", encoding="utf-8").write(new)
print(f"  vandapay: key works; visible to {len(ids)} full-admin account(s), ids {','.join(ids)}")
PY
save "$W/env"
grep -q '^PUBLIC_BASE_URL=https://' "$ENV_FILE" || echo "  vandapay: !! PUBLIC_BASE_URL is not set in backend.env"
echo "  vandapay: configured (test key, no real orders)"
