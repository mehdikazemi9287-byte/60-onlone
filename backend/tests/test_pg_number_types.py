"""Sums and averages leave the API as numbers on both databases (PostgreSQL gives NUMERIC for SUM of BIGINT)."""
import json

from tests.base import AppTestCase


class NumberTypes(AppTestCase):
    def test_sum_is_int_and_avg_is_float(self):
        row = self.db.query_one("SELECT SUM(base_price_minor) AS s, AVG(base_price_minor) AS a, SUM(base_price_minor)*2 AS d FROM products")
        self.assertIs(type(row["s"]), int)
        self.assertIs(type(row["d"]), int)
        self.assertIn(type(row["a"]), (int, float))
        self.assertNotIn('"', json.dumps([row["s"], row["a"], row["d"]]))
        self.assertIsNone(self.db.query_one("SELECT SUM(base_price_minor) AS s FROM products WHERE id<0")["s"])

    def test_shifted_timestamps_have_the_sqlite_shape(self):
        row = self.db.query_one("SELECT datetime('2026-01-01 00:00:10', ?) AS a, strftime('%Y-%m-%dT%H:%M:%SZ','now',?) AS b",
                                ("-10 seconds", "-5 minutes"))
        self.assertEqual(row["a"], "2026-01-01 00:00:00")
        self.assertRegex(row["b"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
