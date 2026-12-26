"""The SQLite -> PostgreSQL data copy: strict value rules always; the real copy when TEST_PG_URL is set."""
from __future__ import annotations

import os
import shutil
import tempfile
import unittest

from scripts.sqlite_to_pg_data import CopyError, convert, copy_field, diagnose, run
from tests.base import PG_TEST_URL, _pg_admin, _pg_database


class ConvertTest(unittest.TestCase):
    def test_exact_or_error(self):
        self.assertEqual(convert("12", "bigint", "x"), 12)
        self.assertIsNone(convert(None, "text", "x"))
        self.assertEqual(convert(5, "text", "x"), "5")
        for value, kind in ((2**31, "integer"), ("12.5", "bigint"), (1.5, "integer"), (b"x", "text"), ("a\x00b", "text")):
            with self.assertRaises(CopyError):
                convert(value, kind, "x")

    def test_copy_text_is_escaped(self):
        self.assertEqual(copy_field("a\tb\\c\nd\r"), "a\\tb\\\\c\\nd\\r")
        self.assertEqual(copy_field(None), "\\N")


@unittest.skipUnless(PG_TEST_URL, "needs TEST_PG_URL")
class CopyTest(unittest.TestCase):
    def setUp(self):
        from app.core.db import Database
        from scripts.seed import seed
        self.dir = tempfile.mkdtemp(prefix="60online-copy-")
        self.path = os.path.join(self.dir, "live.db")
        self.live = Database(self.path)
        seed(self.live)
        self.live.execute("UPDATE products SET title_fa=? WHERE id=(SELECT min(id) FROM products)", ("نیم‌فاصله\t\\N\n«۶۰»",))
        self.name, self.pg = _pg_database(False)
        self.dsn = f"{PG_TEST_URL.rsplit('/', 1)[0]}/{self.name}"

    def tearDown(self):
        self.live.close()
        self.pg.close()
        _pg_admin(f'DROP DATABASE IF EXISTS "{self.name}" WITH (FORCE)')
        shutil.rmtree(self.dir, ignore_errors=True)

    def count(self, db, table):
        return db.query_one(f"SELECT count(*) AS n FROM {table}")["n"]

    def test_check_then_copy_then_refuse(self):
        users, products = self.count(self.live, "users"), self.count(self.live, "products")
        self.assertGreater(products, 0)
        self.assertFalse(run(self.path, self.dsn, commit=False, say=lambda *_: None)["committed"])
        self.assertEqual(self.count(self.pg, "users"), 0)
        run(self.path, self.dsn, commit=True, say=lambda *_: None)
        self.assertEqual((self.count(self.pg, "users"), self.count(self.pg, "products")), (users, products))
        sql = "SELECT title_fa FROM products WHERE id=(SELECT min(id) FROM products)"
        self.assertEqual(self.pg.query_one(sql)["title_fa"], self.live.query_one(sql)["title_fa"])
        with self.pg.write_transaction() as conn:  # sequences continue after the copied ids
            conn.execute("INSERT INTO categories (slug, name_fa, sort_order) VALUES (?,?,?)", ("copy-test", "آزمون", 1))
        with self.assertRaisesRegex(CopyError, "not new"):
            run(self.path, self.dsn, commit=True, say=lambda *_: None)

    def test_broken_link_stops_everything(self):
        import sqlite3
        raw = sqlite3.connect(self.path)  # foreign keys are off on a plain connection
        raw.execute("UPDATE products SET category_id=999999 WHERE id=(SELECT min(id) FROM products)")
        raw.execute("UPDATE products SET base_price_minor='12.5' WHERE id=(SELECT max(id) FROM products)")
        raw.commit()
        raw.close()
        found = diagnose(self.path, self.dsn)  # all problems at once, names and counts only
        self.assertIn("missing-parent:products>categories:1", found)
        self.assertTrue(any(x.startswith("value-does-not-fit-bigint:products.base_price_minor:1") for x in found), found)
        raw = sqlite3.connect(self.path)
        raw.execute("UPDATE products SET base_price_minor=1 WHERE id=(SELECT max(id) FROM products)")
        raw.commit()
        raw.close()
        with self.assertRaisesRegex(CopyError, "missing parents.*products"):
            run(self.path, self.dsn, commit=True, say=lambda *_: None)
        self.assertEqual(self.count(self.pg, "users"), 0)


if __name__ == "__main__":
    unittest.main()
