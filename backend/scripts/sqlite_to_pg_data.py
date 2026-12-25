#!/usr/bin/env python3
"""Copy the whole 60Online SQLite database into a NEW PostgreSQL database and prove that nothing was lost.

    python3 scripts/sqlite_to_pg_data.py --sqlite /path/60online.db --pg postgresql://user:pass@host/db [--check]

* The SQLite file is opened read-only and never changed.
* The target must already be migrated to the same schema version and must hold no users and no orders
  (rows that migrations themselves insert are replaced by the live ones). Anything else is refused.
* One transaction: triggers and foreign keys are paused only inside it; then row counts, a content hash of every
  table and every foreign key are checked. Any difference rolls everything back (exit code 1).
* --check does all of that and then rolls back on purpose.
Needs a PostgreSQL superuser (session_replication_role), as in deploy/docker-compose.prod.yml.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import io
import sqlite3
import sys

INT_RANGE = {"smallint": 2**15, "integer": 2**31, "bigint": 2**63}
INT_TYPES = set(INT_RANGE)


class CopyError(Exception):
    pass


def q(name: str) -> str:
    return '"' + name.replace('"', '""') + '"'


def parse_ts(value: str) -> dt.datetime:
    d = dt.datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    return d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)


def convert(value, pg_type: str, where: str):
    """SQLite value -> value for the PostgreSQL column. Never guesses: what does not fit exactly is an error."""
    if value is None:
        return None
    if pg_type in INT_TYPES:
        if isinstance(value, float) and value.is_integer():
            value = int(value)
        if isinstance(value, str) and value.strip().lstrip("-").isdigit():
            value = int(value)
        if not isinstance(value, int):
            raise CopyError(f"{where}: {type(value).__name__} value in a {pg_type} column")
        if not -INT_RANGE[pg_type] <= value < INT_RANGE[pg_type]:
            raise CopyError(f"{where}: number too large for {pg_type}")
        return value
    if pg_type.startswith("timestamp"):
        try:
            return parse_ts(str(value))
        except ValueError:
            raise CopyError(f"{where}: not a timestamp") from None
    if pg_type in ("double precision", "real", "numeric"):
        return float(value)
    if pg_type == "bytea":
        return value if isinstance(value, bytes) else str(value).encode()
    if isinstance(value, bytes):
        raise CopyError(f"{where}: binary value in a {pg_type} column")
    text = str(value)
    if "\x00" in text:
        raise CopyError(f"{where}: NUL character in text")
    return text


def canon(value) -> str:
    if value is None:
        return "N"
    if isinstance(value, dt.datetime):
        return "T" + value.astimezone(dt.timezone.utc).isoformat()
    if isinstance(value, (bytes, memoryview)):
        return "B" + bytes(value).hex()
    if isinstance(value, int):
        return f"I{int(value)}"
    if isinstance(value, float):
        return "F" + repr(value)
    return f"S{len(value)}:{value}"


class TableHash:
    """Order-independent hash of all rows."""

    def __init__(self) -> None:
        self.rows = 0
        self.total = 0

    def add(self, row) -> None:
        digest = hashlib.sha256("|".join(canon(v) for v in row).encode("utf-8", "surrogatepass")).digest()
        self.total = (self.total + int.from_bytes(digest, "big")) % (1 << 256)
        self.rows += 1

    def key(self):
        return self.rows, self.total


def copy_field(value) -> str:
    if value is None:
        return r"\N"
    if isinstance(value, dt.datetime):
        return value.isoformat()
    if isinstance(value, bytes):
        return r"\\x" + value.hex()
    if isinstance(value, float):
        return repr(value)
    return str(value).replace("\\", "\\\\").replace("\t", "\\t").replace("\n", "\\n").replace("\r", "\\r")


def fetch(cur, sql: str, args=()):
    cur.execute(sql, args)
    return cur.fetchall()


def run(sqlite_path: str, dsn: str, *, commit: bool, say=print) -> dict:
    import psycopg2

    src = sqlite3.connect(f"file:{sqlite_path}?mode=ro", uri=True)
    src.execute("BEGIN")  # one consistent snapshot for the whole copy
    pg = psycopg2.connect(dsn)
    try:
        cur = pg.cursor()
        src_tables = {r[0] for r in src.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'")}
        columns: dict[str, dict[str, str]] = {}
        for table, column, dtype in fetch(cur, """
                SELECT c.table_name, c.column_name, c.data_type FROM information_schema.columns c
                JOIN information_schema.tables t USING (table_schema, table_name)
                WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.is_generated='NEVER'
                ORDER BY c.table_name, c.ordinal_position"""):
            columns.setdefault(table, {})[column] = dtype

        versions = {r[0] for r in src.execute("SELECT version FROM schema_migrations")}
        pg_versions = {r[0] for r in fetch(cur, "SELECT version FROM schema_migrations")}
        if versions != pg_versions:
            raise CopyError(f"schema versions differ: {sorted(versions ^ pg_versions)}")
        for table in ("users", "orders"):
            if fetch(cur, f"SELECT 1 FROM {q(table)} LIMIT 1"):
                raise CopyError(f"target is not new: table {table} already has rows")

        # Every live table must have a home, except leftovers that a rollback script renamed aside; those are reported.
        extra = sorted(src_tables - set(columns))
        left = {t: src.execute(f"SELECT count(*) FROM {q(t)}").fetchone()[0] for t in extra}
        blocking = [t for t in extra if left[t] and "_v0" not in t and not t.startswith("_rollback")]
        if blocking:
            raise CopyError(f"tables with rows but no PostgreSQL twin: {blocking}")
        for table, rows in left.items():
            say(f"  not copied (archive table, stays in the SQLite file): {table}, {rows} rows")

        tables = sorted((src_tables & set(columns)) - {"schema_migrations"})
        for table in tables:
            have = {r[1] for r in src.execute(f"PRAGMA table_info({q(table)})")}
            if have - set(columns[table]):
                raise CopyError(f"{table}: columns missing in PostgreSQL: {sorted(have - set(columns[table]))}")

        cur.execute("SET LOCAL session_replication_role = replica")  # pause triggers and foreign keys
        cur.execute("TRUNCATE " + ", ".join(q(t) for t in tables))   # only rows inserted by the migrations themselves
        total = 0
        for table in tables:
            have = [r[1] for r in src.execute(f"PRAGMA table_info({q(table)})")]
            types = [columns[table][c] for c in have]
            names = ", ".join(q(c) for c in have)
            want, buf = TableHash(), io.StringIO()

            def flush():
                buf.seek(0)
                cur.copy_expert(f"COPY {q(table)} ({names}) FROM STDIN", buf)
                buf.seek(0)
                buf.truncate()

            for n, raw in enumerate(src.execute(f"SELECT {names} FROM {q(table)}"), 1):
                row = [convert(v, t, f"{table}.{c} (row {n})") for v, t, c in zip(raw, types, have)]
                want.add(row)
                buf.write("\t".join(copy_field(v) for v in row) + "\n")
                if n % 5000 == 0:
                    flush()
            flush()
            got = TableHash()
            with pg.cursor(name="verify") as rows:  # server-side cursor: constant memory
                rows.itersize = 5000
                rows.execute(f"SELECT {names} FROM {q(table)}")
                for row in rows:
                    got.add(row)
            if got.key() != want.key():
                raise CopyError(f"{table}: content differs after copy ({want.rows} rows in, {got.rows} rows out)")
            total += want.rows

        for table, column, seq in fetch(cur, """
                SELECT c.table_name, c.column_name, pg_get_serial_sequence(quote_ident(c.table_name), c.column_name)
                FROM information_schema.columns c JOIN information_schema.tables t USING (table_schema, table_name)
                WHERE c.table_schema='public' AND t.table_type='BASE TABLE'
                  AND pg_get_serial_sequence(quote_ident(c.table_name), c.column_name) IS NOT NULL"""):
            top = fetch(cur, f"SELECT max({q(column)}) FROM {q(table)}")[0][0] or 0
            used = src.execute("SELECT seq FROM sqlite_sequence WHERE name=?", (table,)).fetchone()
            top = max(int(top), int(used[0]) if used else 0)  # ids of deleted rows are never given out again
            cur.execute("SELECT setval(%s, %s, %s)", (seq, max(top, 1), top > 0))

        orphans = []
        for name, table, parent, cols, pcols in fetch(cur, """
                SELECT con.conname, con.conrelid::regclass::text, con.confrelid::regclass::text,
                       array(SELECT a.attname::text FROM unnest(con.conkey) WITH ORDINALITY k(n,o)
                             JOIN pg_attribute a ON a.attrelid=con.conrelid AND a.attnum=k.n ORDER BY o),
                       array(SELECT a.attname::text FROM unnest(con.confkey) WITH ORDINALITY k(n,o)
                             JOIN pg_attribute a ON a.attrelid=con.confrelid AND a.attnum=k.n ORDER BY o)
                FROM pg_constraint con WHERE con.contype='f' AND con.connamespace='public'::regnamespace"""):
            on = " AND ".join(f"p.{q(b)}=c.{q(a)}" for a, b in zip(cols, pcols))
            filled = " AND ".join(f"c.{q(a)} IS NOT NULL" for a in cols)
            bad = fetch(cur, f"SELECT count(*) FROM {table} c WHERE {filled} "
                             f"AND NOT EXISTS (SELECT 1 FROM {parent} p WHERE {on})")[0][0]
            if bad:
                orphans.append(f"{table}.{','.join(cols)} -> {parent}: {bad}")
        if orphans:
            raise CopyError("rows pointing at missing parents: " + "; ".join(orphans))

        if commit:
            pg.commit()
            cur.execute("ANALYZE")  # planner statistics for the freshly loaded tables
            pg.commit()
        else:
            pg.rollback()
        return {"tables": len(tables), "rows": total, "archived": left, "committed": commit}
    except BaseException:
        pg.rollback()
        raise
    finally:
        pg.close()
        src.close()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--sqlite", required=True)
    ap.add_argument("--pg", required=True)
    ap.add_argument("--check", action="store_true", help="verify everything, then roll back")
    a = ap.parse_args()
    try:
        r = run(a.sqlite, a.pg, commit=not a.check)
    except CopyError as exc:
        print(f"!! STOP, PostgreSQL left unchanged: {exc}")
        return 1
    print(f"OK {r['tables']} tables, {r['rows']} rows, content and links verified"
          + ("" if r["committed"] else " (check only, rolled back)"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
