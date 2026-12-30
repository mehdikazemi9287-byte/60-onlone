"""Official pictures: exact match, only where there is none, once."""
import json

from scripts import load_official_images as oi
from tests.base import AppTestCase

DATA = json.loads(oi.DATA.read_text(encoding="utf-8"))
ACTION = oi.RUNS[0][0]


class OfficialImagesTests(AppTestCase):
    def test_fills_empty_only_and_once(self):
        with self.db.write_transaction() as c:
            for i, (item, img) in enumerate(((DATA["items"][0], "[]"), (DATA["items"][1], '["/mine.jpg"]'))):
                c.execute("INSERT INTO master_products (id, public_product_id, canonical_name_fa, brand, category, image_urls_json, status, provenance) "
                          "VALUES (?,?,?,?,'supermarket',?,'active','real')", (9100 + i, f"t-{i}", item["name"], item["brand"], img))
        out = oi.load(self.db, DATA, ACTION)
        self.assertEqual((out["added"], len(out["skipped"])), (1, len(DATA["items"]) - 1))
        get = lambda i: json.loads(self.db.query_one("SELECT image_urls_json FROM master_products WHERE id=?", (i,))["image_urls_json"])
        self.assertEqual(get(9100), [DATA["items"][0]["image"]])
        self.assertEqual(get(9101), ["/mine.jpg"])
        self.assertIsNone(oi.load(self.db, DATA, ACTION))

    def test_file_is_official_and_unique(self):
        names = [(i["name"], i["brand"]) for i in DATA["items"]]
        self.assertEqual(len(names), len(set(names)))
        for i in DATA["items"]:
            self.assertTrue(i["image"].startswith(("https://www.golestan.com/wp-content/uploads/", "https://fastcdn.pro/FileGallery/tavazostore.com/")))
