#!/usr/bin/env bash
# PostgreSQL for the live site. Plan and rollback: docs/POSTGRES-MOVE-FA.md
#   pg-live.sh wanted          exit 0 when this release carries an owner approval (deploy/pg-move.approved) not used yet
#   pg-live.sh enabled         exit 0 when the live site runs on PostgreSQL
#   pg-live.sh install         server container (internal network only, no published port), passwords, nightly backup
#   pg-live.sh move DIR        called by sqlite-upgrade.sh switch while the backend is stopped; DIR = this release's backup
#   pg-live.sh dump FILE       verified dump of the live database
#   pg-live.sh stage-refresh   live data into the separate stage database
#   pg-live.sh restore FILE    live database from a dump; the present one is renamed and kept
#   pg-live.sh off             next start uses SQLite again (nothing removed)
#   pg-live.sh counts [db]     row counts
# Nothing is deleted. The SQLite file is only read. Passwords are made on this server and never printed.
set -Eeuo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
SEC="${SEC:-/opt/60online/secrets}"
LIVE="${LIVE:-/srv/60online/data}"
PGROOT="${PGROOT:-/srv/60online/pg}"
BK="${BK:-/root/backups-60online}"
APPROVAL="${APPROVAL:-$HERE/pg-move.approved}"
IMG="${APP_IMAGE:-sixty-backend:latest}"
C=sixty-pg; NET=sixtydb
MARK="$SEC/pg-live.on"; USED="$SEC/pg-move.used"
TS=$(date +%Y%m%d-%H%M%S)
stop() { echo "  pg: !! $*"; exit 1; }
psqlc() { docker exec -i "$C" psql -XqAt -v ON_ERROR_STOP=1 -U sixty -d "$1" -c "$2"; }
enabled() { [ -f "$MARK" ]; }
wait_pg() {  # over TCP: the first-start temporary server listens on the socket only
  for _ in $(seq 1 60); do docker exec "$C" pg_isready -q -h 127.0.0.1 -U sixty -d sixty 2>/dev/null && return 0; sleep 2; done
  docker logs --tail 5 "$C" 2>&1; return 1
}
in_app() {  # one-off command of the new backend image; $1=DATABASE_URL source file, rest = docker args and command
  local f="$1"; shift
  docker run --rm --network "$NET" --env-file "$SEC/backend.env" -e APP_ENV=staging --env-file "$f" "$@"
}
dump() {
  [ ! -e "$1" ] || stop "$1 exists"
  mkdir -p "$(dirname "$1")"
  (umask 077; docker exec "$C" pg_dump -Fc --no-owner -U sixty sixty >"$1.part")
  docker exec -i "$C" pg_restore --list <"$1.part" >/dev/null || stop "dump not readable: $1.part"
  mv "$1.part" "$1"; echo "  pg: dump $1 ($(du -h "$1" | cut -f1))"
}
load() {  # $1=dump $2=database
  docker exec -i "$C" pg_restore --clean --if-exists --no-owner --exit-on-error --single-transaction -U sixty -d "$2" <"$1"
}
set_aside() {  # rename the live database; an empty one takes its place
  local old="sixty_kept_${TS//-/_}"
  psqlc postgres "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='sixty'" >/dev/null
  psqlc postgres "ALTER DATABASE sixty RENAME TO $old"
  psqlc postgres "CREATE DATABASE sixty"; echo "  pg: previous database kept as $old"
}

case "${1:-}" in
  enabled) enabled ;;
  wanted)
    [ -f "$APPROVAL" ] || exit 1
    ! enabled || exit 1
    h=$(sha256sum "$APPROVAL" | cut -c1-64)
    ! grep -qx "$h" "$USED" 2>/dev/null ;;
  install)
    [ -f "$SEC/backend.env" ] || stop "$SEC/backend.env not found"
    umask 077
    if [ ! -f "$SEC/pg-server.env" ]; then
      PW=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')
      printf 'DATABASE_URL=postgresql://sixty:%s@pgdb:5432/sixty\n' "$PW" >"$SEC/pg-live.env"
      printf 'DATABASE_URL=postgresql://sixty:%s@pgdb:5432/sixty_stage\n' "$PW" >"$SEC/pg-stage.env"
      printf 'POSTGRES_USER=sixty\nPOSTGRES_DB=sixty\nPOSTGRES_PASSWORD=%s\nPOSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C\n' "$PW" >"$SEC/pg-server.env"
      unset PW
    fi
    docker network inspect "$NET" >/dev/null 2>&1 || docker network create --internal "$NET" >/dev/null
    if ! docker inspect "$C" >/dev/null 2>&1; then
      P="${PG_IMAGE:-}"
      if [ -z "$P" ]; then
        for i in postgres:16-alpine docker.arvancloud.ir/postgres:16-alpine; do
          if docker image inspect "$i" >/dev/null 2>&1 || timeout 600 docker pull -q "$i" >/dev/null 2>&1; then P=$i; break; fi
        done
      fi
      [ -n "$P" ] || stop "no PostgreSQL image reachable"
      mkdir -p "$PGROOT"
      docker run -d --name "$C" --restart always --network "$NET" --network-alias pgdb --env-file "$SEC/pg-server.env" \
        --memory 512m --shm-size 128m --log-opt max-size=10m --log-opt max-file=3 \
        -v "$PGROOT:/var/lib/postgresql/data" "$P" postgres -c shared_buffers=128MB -c max_connections=60 >/dev/null
    else
      docker start "$C" >/dev/null
    fi
    wait_pg || stop "server did not start"
    [ "$(psqlc postgres "SELECT count(*) FROM pg_database WHERE datname='sixty_stage'")" = 1 ] || psqlc postgres "CREATE DATABASE sixty_stage"
    if [ -d /run/systemd/system ]; then   # nightly dump at 01:40 server time, from a copy that outlives this checkout
      install -m 0755 "$HERE/pg-live.sh" /usr/local/sbin/60online-pg-live
      cat >/etc/systemd/system/60online-pg-backup.service <<U
[Unit]
Description=60online nightly PostgreSQL dump
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/60online-pg-live nightly
U
      cat >/etc/systemd/system/60online-pg-backup.timer <<U
[Unit]
Description=60online nightly PostgreSQL dump
[Timer]
OnCalendar=*-*-* 01:40:00
Persistent=true
[Install]
WantedBy=timers.target
U
      systemctl daemon-reload && systemctl enable --now 60online-pg-backup.timer >/dev/null 2>&1 || stop "backup timer not enabled"
    fi
    echo "  pg: server ready (internal network $NET, data $PGROOT)" ;;
  nightly)
    enabled || { echo "  pg: site not on PostgreSQL, no dump"; exit 0; }
    # one word for /api/v1/health (pg_backup): a night without a backup must be seen
    word=failed; note() { mkdir -p "$LIVE/ops" && echo "$word-${TS%%-*}" >"$LIVE/ops/pg-backup.status" && chmod 755 "$LIVE/ops" && chmod 644 "$LIVE/ops/pg-backup.status"; }
    trap note EXIT
    mkdir -p "$BK"
    [ "$(df -Pm "$BK" | awk 'NR==2{print $4}')" -ge 1500 ] || stop "less than 1.5 GB of disk free: no dump tonight"
    dump "$BK/pg-nightly/sixty-$TS.dump"; word=ok ;;
  move)
    D="${2:?backup dir}"
    enabled && stop "already on PostgreSQL"
    [ -f "$APPROVAL" ] || stop "no owner approval in this release"
    # used up by the attempt, not by its success: a failed move must not pause the site again at every later release
    sha256sum "$APPROVAL" | cut -c1-64 >>"$USED"
    W="$D/pg-move"; mkdir -p "$W"
    python3 - "$LIVE/60online.db" "$W/final.db" <<'PY'
import sqlite3, sys
s = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True); d = sqlite3.connect(sys.argv[2])
s.backup(d); d.close(); s.close()
PY
    chown -R 10001:10001 "$W"; chmod 755 "$W"
    # $D sits under /root (0700): fine, the bind mount is made by the Docker daemon
    printf 'DATABASE_URL=sqlite:////t/final.db\n' >"$D/pg-move-src.env"
    in_app "$D/pg-move-src.env" -v "$W:/t" --entrypoint python "$IMG" -m scripts.migrate | tail -n 1
    [ "$(psqlc sixty "SELECT count(*) FROM pg_tables WHERE schemaname='public'")" = 0 ] || set_aside
    in_app "$SEC/pg-live.env" --entrypoint python "$IMG" -m scripts.migrate | tail -n 1
    in_app "$SEC/pg-live.env" -v "$W:/t" --entrypoint sh "$IMG" -c \
      'python scripts/sqlite_to_pg_data.py --sqlite /t/final.db --pg "$DATABASE_URL"'
    date -u +%FT%TZ >"$MARK"
    echo "  pg: MOVED. SQLite file left as it is: $LIVE/60online.db" ;;
  dump) dump "${2:?file}" ;;
  stage-refresh)
    enabled || stop "live is not on PostgreSQL"
    F="$BK/pg-stage/stage-$TS.dump"; dump "$F"
    psqlc postgres "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname='sixty_stage'" >/dev/null
    psqlc sixty_stage "DROP SCHEMA public CASCADE; CREATE SCHEMA public" 2>/dev/null   # the stage copy only, never live
    load "$F" sixty_stage; echo "  pg: stage database refreshed from live" ;;
  restore)
    F="${2:?dump}"; [ -f "$F" ] || stop "$F not found"
    docker exec -i "$C" pg_restore --list <"$F" >/dev/null || stop "$F is not a readable dump"
    set_aside; load "$F" sixty; echo "  pg: live database restored from $F" ;;
  off) enabled && mv "$MARK" "$MARK.off-$TS"; echo "  pg: off; the site starts on SQLite" ;;
  counts)
    for t in products suppliers orders users organizations schema_migrations; do
      printf '  %-18s %s\n' "$t" "$(psqlc "${2:-sixty}" "SELECT count(*) FROM $t" 2>/dev/null || echo -)"
    done ;;
  *) sed -n 2,13p "$0"; exit 2 ;;
esac
