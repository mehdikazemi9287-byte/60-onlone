"""Synthetic fixtures only, isolated in a fresh in-memory SQLite database."""
import re
import sqlite3
import unittest
from unittest.mock import patch

from app.core import migrator
from app.core.db import SQLiteBackend
from app.services.pack_catalog import PACKS, apply


class PackDisplayTextMigration(unittest.TestCase):
    def setUp(self):
        self.db = SQLiteBackend(":memory:")
        self.addCleanup(self.db.close)
        self.conn = self.db.connection
        migrations = migrator.discover()
        self.change = [m for m in migrations if m[0] == "0096"]
        self.assertEqual(len(self.change), 1)
        with patch.object(migrator, "discover", return_value=[m for m in migrations if m[0] < "0096"]):
            migrator.upgrade(self.db)

    def upgrade(self):
        with patch.object(migrator, "discover", return_value=self.change):
            return migrator.upgrade(self.db)

    def add_pack(self, slug, title, purpose="توضیح آزمایشی"):
        self.conn.execute(
            """INSERT INTO packs (slug, title_fa, purpose_fa, kind, audience, provenance)
               VALUES (?, ?, ?, 'custom', 'household', 'test')""", (slug, title, purpose)
        )

    def rows(self, sql):
        return [tuple(row) for row in self.conn.execute(sql)]

    def test_exact_titles_match_current_catalog_and_history_survives_replay(self):
        expected = {}
        for slug, title, _, _, _, _, _, purpose, *_ in PACKS:
            self.add_pack(slug, title, purpose)
            expected[slug] = (re.sub("^پک ", "سبد آماده ", title), purpose.replace("ساخت پک ", "ساخت سبد آماده ", 1))
        before = self.rows("SELECT id, slug, title_fa, purpose_fa FROM packs ORDER BY id")
        self.assertEqual(self.upgrade(), ["0096"])
        self.assertEqual(self.rows("SELECT id, slug, title_fa, purpose_fa FROM packs ORDER BY id"),
                         [(pid, slug, *expected[slug]) for pid, slug, _, _ in before])
        history = self.rows("SELECT source_field, row_id, source_key, old_text, new_text FROM pack_display_text_history")
        titles = [row[1:] for row in history if row[0] == "packs.title_fa"]
        self.assertEqual(len(titles), 19)
        self.assertCountEqual(titles, [(pid, slug, title, expected[slug][0])
                                       for pid, slug, title, _ in before if title.startswith("پک ")])
        self.assertEqual([row[2:] for row in history if row[0] == "packs.purpose_fa"],
                         [("custom-org", next(p for _, s, _, p in before if s == "custom-org"), expected["custom-org"][1])])
        self.assertEqual(self.upgrade(), [])
        self.conn.execute("UPDATE packs SET title_fa='ویرایش آزمایشی' WHERE slug='yalda'")
        self.conn.executescript(self.change[0][2].read_text(encoding="utf-8"))
        self.assertEqual(self.rows("SELECT title_fa FROM packs WHERE slug='yalda'"), [("ویرایش آزمایشی",)])
        self.assertCountEqual(self.rows("SELECT source_field, row_id, source_key, old_text, new_text FROM pack_display_text_history"), history)

    def test_other_titles_and_manually_edited_labels_are_untouched(self):
        self.add_pack("yalda", "پک آزمایشی")
        self.add_pack("test-other", "پک شب یلدا")
        self.add_pack("custom-org", "سبد آماده سفارشی سازمانی", "توضیح پک آزمایشی")
        before = self.rows("SELECT * FROM packs ORDER BY id")
        self.conn.execute("UPDATE categories SET name_fa='نام آزمایشی' WHERE slug='gift-seasonal'")
        self.upgrade()
        self.assertEqual(self.rows("SELECT * FROM packs ORDER BY id"), before)
        self.assertEqual(self.rows("SELECT name_fa FROM categories WHERE slug='gift-seasonal'"), [("نام آزمایشی",)])
        self.assertEqual(self.rows("SELECT count(*) FROM pack_display_text_history WHERE source_field LIKE 'packs.%'"), [(0,)])

    def test_catalog_labels_are_archived_before_change(self):
        self.upgrade()
        for table, count in (("categories", 6), ("attribute_definitions", 2), ("category_variation_themes", 1)):
            rows = self.rows(f"""SELECT h.old_text, h.new_text, t.name_fa FROM {table} t
                                 JOIN pack_display_text_history h ON h.row_id=t.id
                                 WHERE h.source_field='{table}.name_fa'""")
            self.assertEqual(len(rows), count)
            for old, new, actual in rows:
                self.assertIn("پک", old)
                self.assertNotIn("پک", new)
                self.assertEqual(actual, new)

    def test_failure_after_archiving_rolls_back_the_whole_migration(self):
        self.add_pack("yalda", "پک شب یلدا")
        self.conn.execute("""CREATE TRIGGER test_stop BEFORE UPDATE OF name_fa ON categories
                             BEGIN SELECT RAISE(ABORT, 'test stop'); END""")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "test stop"):
            self.upgrade()
        self.assertEqual(self.rows("SELECT title_fa FROM packs"), [("پک شب یلدا",)])
        self.assertEqual(migrator.current_version(self.db), "0095")
        self.assertEqual(self.rows("SELECT name FROM sqlite_master WHERE name='pack_display_text_history'"), [])

    def test_catalog_refresh_preserves_manual_names_and_uses_new_defaults(self):
        self.add_pack("yalda", "عنوان آزمایشی")
        self.upgrade()
        apply(self.conn)
        self.assertEqual(self.rows("SELECT title_fa, purpose_fa FROM packs WHERE slug='yalda'"),
                         [("عنوان آزمایشی", "توضیح آزمایشی")])
        self.assertEqual(self.rows("SELECT title_fa FROM packs WHERE slug='nowruz'"), [("پک نوروز",)])
        self.assertEqual(self.rows("SELECT count(*) FROM pack_display_text_history WHERE source_field LIKE 'packs.%'"), [(0,)])

    def test_postgres_twin_has_the_same_mappings_and_updates(self):
        path = self.change[0][2]
        pg_sql = (migrator.MIGRATIONS_PG_DIR / path.name).read_text(encoding="utf-8")
        sqlite_sql = path.read_text(encoding="utf-8")
        self.assertEqual(migrator._split_pg_statements(pg_sql.replace("TIMESTAMPTZ", "TEXT")),
                         migrator._split_pg_statements(sqlite_sql))

    def test_0109_puts_pack_names_back_and_rolls_back(self):
        for slug, title, _, _, _, _, _, purpose, *_ in PACKS:
            self.add_pack(slug, title, purpose)
        self.add_pack("manual", "سبد آماده دستی")
        original = self.rows("SELECT slug, title_fa, purpose_fa FROM packs ORDER BY id")
        self.upgrade()
        renamed = self.rows("SELECT slug, title_fa, purpose_fa FROM packs ORDER BY id")
        self.assertNotEqual(renamed, original)
        path = next(m[2] for m in migrator.discover() if m[0] == "0109")
        self.conn.executescript(path.read_text(encoding="utf-8"))
        self.assertEqual(self.rows("SELECT slug, title_fa, purpose_fa FROM packs ORDER BY id"), original)
        self.assertEqual((migrator.MIGRATIONS_PG_DIR / path.name).read_text(encoding="utf-8"), path.read_text(encoding="utf-8"))
        self.conn.executescript((path.parents[1] / "rollback" / path.name).read_text(encoding="utf-8"))
        self.assertEqual(self.rows("SELECT slug, title_fa, purpose_fa FROM packs ORDER BY id"), renamed)
