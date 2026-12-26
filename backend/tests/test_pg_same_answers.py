"""The site must answer the same on SQLite and PostgreSQL (docs/POSTGRES-MOVE-FA.md).

Three guards against differences that ordinary tests do not notice:
* every literal SQL statement of the app is prepared (not run) on PostgreSQL, tested code path or not;
* sorting by a column that may be empty says where the empty ones go (SQLite: first, PostgreSQL: last);
* LIKE, lost connections and waiting writers behave as on SQLite.
The PostgreSQL parts run with TEST_PG_URL.
"""
from __future__ import annotations

import ast
import re
import threading
import unittest
from collections import defaultdict
from pathlib import Path

from tests.base import PG_TEST_URL, AppTestCase

APP = Path(__file__).resolve().parents[1] / "app"
SKIP = {"db.py", "migrator.py", "catalog_nullable_migration.py"}  # the adapter itself, and SQLite-only DDL
_WORDS = {"ON", "WHERE", "LEFT", "JOIN", "INNER", "ORDER", "GROUP", "LIMIT", "CROSS", "UNION", "SET"}


def _text(node):
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        return "".join(v.value if isinstance(v, ast.Constant) else " 0 " for v in node.values)
    return None


def _sources():
    for path in sorted(APP.rglob("*.py")):
        if path.name not in SKIP:
            yield path.relative_to(APP), ast.parse(path.read_text(encoding="utf-8"))


class SameAnswersTests(AppTestCase):
    seed_data = False

    def test_sorts_on_empty_values_are_explicit(self):
        nullable = defaultdict(dict)
        for t in self.db.query("SELECT name FROM sqlite_master WHERE type='table'"):
            for c in self.db.query(f"PRAGMA table_info({t['name']})"):
                nullable[t["name"]][c["name"]] = not c["notnull"] and not dict(c).get("pk")
        found = []
        for path, tree in _sources():
            for node in ast.walk(tree):
                sql = _text(node)
                if not sql or "ORDER BY" not in sql.upper():
                    continue
                names = {}
                for m in re.finditer(r"\b(?:FROM|JOIN)\s+(\w+)(?:\s+(?:AS\s+)?(\w+))?", sql, re.I):
                    if m[1] in nullable:
                        names[m[1]] = m[1]
                        if m[2] and m[2].upper() not in _WORDS:
                            names[m[2]] = m[1]
                for m in re.finditer(r"ORDER\s+BY\s+((?:[^()\n;]|\([^()]*\))+?)(?=\bLIMIT\b|\)|$|\n|;)", sql, re.I):
                    for item in re.split(r",(?![^()]*\))", m[1]):
                        one = re.fullmatch(r"(?:(\w+)\.)?(\w+)(?:\s+(?:ASC|DESC))?", item.strip(), re.I)
                        if not one:
                            continue
                        alias, col = one.groups()
                        tables = [names[alias]] if alias in names else [] if alias else [t for t in set(names.values()) if col in nullable[t]]
                        # fine when the same statement leaves empty values out, or sorts them explicitly first
                        guarded = re.search(rf"\b{col}\s+IS\s+(?:NOT\s+)?NULL|\b{col}\s*(?:<=|>=|<|>)", sql, re.I)
                        if any(nullable[t].get(col) for t in tables) and not guarded:
                            found.append(f"{path}: ORDER BY {item.strip()}")
        self.assertEqual(sorted(set(found) - {
            # owner links are chosen by role first; the supplier id only breaks ties and is never empty there
            *(f"api/v1/{f}.py: ORDER BY supplier_id" for f in
              ("accounting_connectors", "connector_wizard", "connectors", "import_jobs", "integration_events", "invoices")),
        }), [], "say NULLS FIRST (for ASC) or NULLS LAST (for DESC), so both databases sort alike")

    def test_like_ignores_latin_case_and_takes_backslash_literally(self):
        for value, pattern, want in (("SKU-ABC", "%abc%", 1), ("a\\b", "a\\b", 1), ("پک یلدا", "%یلدا%", 1), ("abc", "a_d", 0)):
            self.assertEqual(self.db.query_one("SELECT CASE WHEN ? LIKE ? THEN 1 ELSE 0 END AS hit", (value, pattern))["hit"], want, value)
        self.assertEqual(self.db.query_one("SELECT CASE WHEN '50%' LIKE ? ESCAPE '\\' THEN 1 ELSE 0 END AS hit", ("50\\%",))["hit"], 1)
        self.assertEqual(self.db.query_one("SELECT CASE WHEN 'ABC' NOT LIKE '%'||?||'%' THEN 1 ELSE 0 END AS hit", ("b",))["hit"], 0)

    @unittest.skipUnless(PG_TEST_URL, "needs PostgreSQL")
    def test_every_literal_statement_is_valid_postgresql(self):
        import psycopg2

        from app.core.db import _adapt_pg_sql

        bad, checked = [], 0
        conn = self.db._connect()
        conn.autocommit = True
        cur = conn.cursor()
        for path, tree in _sources():
            for node in ast.walk(tree):
                if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)
                        and node.func.attr in ("execute", "query", "query_one") and node.args):
                    continue
                sql = node.args[0].value if isinstance(node.args[0], ast.Constant) else None
                if isinstance(sql, str) and "%s" in sql:
                    continue  # already written for psycopg2 (outbox worker, own cursor)
                if not isinstance(sql, str) or not re.match(r"\s*(SELECT|INSERT|UPDATE|DELETE|WITH)\b", sql, re.I):
                    continue
                named = re.search(r"(?<![:\w']):[a-z_]\w*", sql) and "?" not in sql
                n = iter(range(1, 999))
                out = re.sub(r"%s|%\(\w+\)s", lambda _m: f"${next(n)}", _adapt_pg_sql(sql, {} if named else None)).replace("%%", "%")
                checked += 1
                try:
                    cur.execute("PREPARE probe AS " + out)
                    cur.execute("DEALLOCATE probe")
                except psycopg2.Error as exc:
                    if exc.pgcode != "42P18":  # type of a parameter unknown without its value: not a fault
                        bad.append(f"{path}:{node.lineno} {str(exc).splitlines()[0]}")
        conn.close()
        self.assertGreater(checked, 2000)
        self.assertEqual(bad, [])

    @unittest.skipUnless(PG_TEST_URL, "needs PostgreSQL")
    def test_server_restart_is_not_seen_by_the_next_request(self):
        def cut():
            pid = self.db.query_one("SELECT pg_backend_pid() AS pid")["pid"]
            other = self.db._connect()
            with other.cursor() as cur:
                cur.execute("SELECT pg_terminate_backend(%s, 5000)", (pid,))
            other.close()

        cut()
        self.assertEqual(self.db.query_one("SELECT 1 AS n")["n"], 1)
        cut()
        with self.db.read_transaction() as conn:
            self.assertEqual(conn.execute("SELECT 2 AS n").fetchone()["n"], 2)
        cut()
        with self.db.write_transaction() as conn:
            conn.execute("INSERT INTO categories (slug, name_fa) VALUES ('pg-cut','[TEST ONLY]')")
        self.assertEqual(self.db.query_one("SELECT COUNT(*) AS n FROM categories WHERE slug='pg-cut'")["n"], 1)
        # Lost in the middle of the work: an error, never half a write or a silent second try.
        with self.assertRaises(Exception):
            with self.db.write_transaction() as conn:
                conn.execute("INSERT INTO categories (slug, name_fa) VALUES ('pg-half','[TEST ONLY]')")
                cut()
                conn.execute("SELECT 1")
        self.assertEqual(self.db.query_one("SELECT COUNT(*) AS n FROM categories WHERE slug='pg-half'")["n"], 0)

    def test_parallel_single_writes_get_their_own_id(self):
        wrong, start = [], threading.Barrier(6)

        def work(k):
            start.wait()
            for i in range(15):
                slug = f"par-{k}-{i}"
                rid = self.db.execute("INSERT INTO categories (slug, name_fa) VALUES (?,'[TEST ONLY]')", (slug,)).lastrowid
                if self.db.query_one("SELECT slug FROM categories WHERE id=?", (rid,))["slug"] != slug:
                    wrong.append(slug)
            self.db.close()

        threads = [threading.Thread(target=work, args=(k,)) for k in range(6)]
        [t.start() for t in threads]
        [t.join() for t in threads]
        self.assertEqual(wrong, [])
