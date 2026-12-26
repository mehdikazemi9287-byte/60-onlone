#!/usr/bin/env bash
# Rehearsal of the move to PostgreSQL on a COPY of the live data (owner approval 2026-12-24, docs/approvals/).
# Called by "release.sh stage" only. Source: the stage copy ($STAGE/60online.db). The live site, the live database and
# backend.env are never opened. Both test containers sit on an internal Docker network: no published port, no
# internet, no SMS or payment key. Nothing is deleted: at the end the containers are stopped and the folder stays.
#   result: /var/log/60online-autodeploy/pg-rehearsal.txt   (counts, timings, table names; no personal data)
set -Eeuo pipefail
STAGE="${STAGE:-/srv/60online-stage/data}"
ROOT="${PGTEST_ROOT:-/srv/60online-pgtest}"
OUT="${PGTEST_OUT:-/var/log/60online-autodeploy/pg-rehearsal.txt}"
APP_IMAGE="${APP_IMAGE:-sixtystage-backend:latest}"
NET=sixtypgtest
TS=$(date +%Y%m%d-%H%M%S)
W="$ROOT/$TS"
DB="sixtypgtest-db-$TS"; APP="sixtypgtest-app-$TS"

mkdir -p "$(dirname "$OUT")"
[ ! -e "$OUT" ] || mv "$OUT" "$OUT.prev-$TS"   # older result kept
exec > >(tee "$OUT") 2>&1
echo "== PostgreSQL rehearsal $TS (copy only)"
# One coarse word for /api/v1/health (no detail): passed-<date> or failed-<step>-<date>
STATUS="${PGTEST_STATUS:-/srv/60online/data/ops/pg-rehearsal.status}"
STEP=start
stop() { echo "!! STOP: $*"; exit 1; }
finish() {
  local rc=$? word
  [ "$rc" = 0 ] && word=passed || word="failed-$STEP"
  mkdir -p "$(dirname "$STATUS")" 2>/dev/null && echo "$word-${TS%%-*}" >"$STATUS" && chmod 755 "$(dirname "$STATUS")" && chmod 644 "$STATUS" || true
  # why the data step failed: table and column names with counts, no data (shown in /api/v1/health)
  if [ "$rc" != 0 ] && [ "$STEP" = data ]; then
    docker exec "$APP" sh -c 'python scripts/sqlite_to_pg_data.py --sqlite /t/copy.db --pg "$PG_URL" --diagnose' 2>/dev/null | tail -n 1 | cut -c1-900 >"$STATUS.reason" || true
    chmod 644 "$STATUS.reason" 2>/dev/null || true; echo "  reason: $(cat "$STATUS.reason" 2>/dev/null)"
  elif [ -e "$STATUS.reason" ]; then echo none >"$STATUS.reason"; fi
  docker stop -t 10 "$APP" "$DB" >/dev/null 2>&1 || true
  echo "== containers stopped, live untouched, exit $rc"
  sleep 1
}
trap finish EXIT

[ -f "$STAGE/60online.db" ] || stop "no stage copy at $STAGE"
docker image inspect "$APP_IMAGE" >/dev/null 2>&1 || stop "image $APP_IMAGE missing"
free_mb=$(df -Pm "$(dirname "$ROOT")" | awk 'NR==2{print $4}'); mem_mb=$(awk '/MemAvailable/{print int($2/1024)}' /proc/meminfo)
echo "  free disk ${free_mb} MB, available memory ${mem_mb} MB, cpus $(nproc)"
STEP=disk; [ "$free_mb" -ge 3000 ] || stop "less than 3 GB of disk free"
STEP=memory; [ "$mem_mb" -ge 1100 ] || stop "less than 1.1 GB of memory available"

STEP=image; PG_IMAGE="${PG_IMAGE:-}"
if [ -z "$PG_IMAGE" ]; then
  for i in postgres:16-alpine docker.arvancloud.ir/postgres:16-alpine; do   # second: ArvanCloud's mirror of Docker Hub
    if docker image inspect "$i" >/dev/null 2>&1 || timeout 600 docker pull -q "$i" >/dev/null 2>&1; then PG_IMAGE=$i; break; fi
    echo "  image $i not available"
  done
fi
[ -n "$PG_IMAGE" ] || stop "no PostgreSQL image reachable from this server"
echo "  database image $PG_IMAGE"

STEP=server; umask 077
mkdir -p "$W/app" "$W/pg"
python3 - "$STAGE/60online.db" "$W/app/copy.db" <<'PY'
import sqlite3, sys
s = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True); d = sqlite3.connect(sys.argv[2])
s.backup(d); d.close(); s.close()
PY
chown -R 10001:10001 "$W/app"
echo "  copy $(du -m "$W/app/copy.db" | cut -f1) MB"
PW=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')
printf 'POSTGRES_PASSWORD=%s\nPOSTGRES_USER=sixty\nPOSTGRES_DB=sixty\nPOSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C\n' "$PW" >"$W/db.env"
printf 'PG_URL=postgresql://sixty:%s@pgdb:5432/sixty\nSECRET_KEY=%s\nAPP_ENV=staging\nRATE_LIMIT_PER_MINUTE=0\nMEDIA_ROOT=/t/media\nDOCUMENT_STORAGE_DIR=/t/documents\nSEED_ON_START=0\n' \
  "$PW" "$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')" >"$W/app.env"
unset PW

docker network inspect "$NET" >/dev/null 2>&1 || docker network create --internal "$NET" >/dev/null
docker run -d --name "$DB" --network "$NET" --network-alias pgdb --env-file "$W/db.env" --cpus 1 --memory 384m \
  -v "$W/pg:/var/lib/postgresql/data" "$PG_IMAGE" >/dev/null
docker run -d --name "$APP" --network "$NET" --env-file "$W/app.env" --cpus 1 --memory 640m -v "$W/app:/t" \
  --entrypoint sleep "$APP_IMAGE" 5400 >/dev/null
ok=0
for _ in $(seq 1 60); do   # over TCP: the first-start temporary server listens on the socket only
  docker exec "$DB" pg_isready -q -h 127.0.0.1 -U sixty -d sixty && { ok=1; break; }; sleep 2
done
[ "$ok" = 1 ] || stop "PostgreSQL did not start: $(docker logs --tail 5 "$DB" 2>&1)"

in_app() { docker exec "$APP" sh -c "$1"; }
STEP=schema; echo "== 1. schema"
in_app 'DATABASE_URL=$PG_URL python -m scripts.migrate' | tail -n 2
STEP=data; echo "== 2. data: check, then copy"
t0=$(date +%s)
in_app 'python scripts/sqlite_to_pg_data.py --sqlite /t/copy.db --pg "$PG_URL" --check'
in_app 'python scripts/sqlite_to_pg_data.py --sqlite /t/copy.db --pg "$PG_URL"'
echo "  check and copy took $(( $(date +%s) - t0 )) s; PostgreSQL folder $(du -sm "$W/pg" | cut -f1) MB"
STEP=answers; echo "== 3. same questions to both databases, one after the other"
for k in sqlite pg; do
  url='sqlite:////t/copy.db'; [ "$k" = sqlite ] || url='$PG_URL'
  docker exec -d "$APP" sh -c "DATABASE_URL=\"$url\" exec gunicorn app.wsgi:app --bind 127.0.0.1:8000 --workers 1 --threads 8 --timeout 60 --log-level error --error-logfile /t/$k.log --pid /t/$k.pid"
  in_app 'for i in $(seq 1 60); do python -c "import urllib.request as u; u.urlopen(\"http://127.0.0.1:8000/api/v1/health\", timeout=3)" 2>/dev/null && exit 0; sleep 1; done; exit 1' || stop "$k test server did not start"
  in_app "python scripts/pg_rehearsal_probe.py probe http://127.0.0.1:8000 /t/$k.json"
  in_app "kill \$(cat /t/$k.pid); sleep 4"
done
in_app 'python scripts/pg_rehearsal_probe.py compare /t/sqlite.json /t/pg.json' || stop "answers differ (see above)"
echo "== REHEARSAL PASSED"
