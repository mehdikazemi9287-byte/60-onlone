"""Bulk listing queries under the launch scope must answer exactly like the per-product rule, in a fixed number of queries."""
import json
import random
import threading

from app.services import launch_policy, storefront_service as sf
from tests.base import AppTestCase, sqlite_only


class SearchScaleTest(AppTestCase):
    def setUp(self):
        super().setUp()
        rnd = random.Random(7)
        self.ids = []
        with self.db.write_transaction() as c:
            c.execute("UPDATE suppliers SET provenance='real', status='active'")
            loc = [tuple(r) for r in c.execute("SELECT supplier_id, MIN(id) FROM supplier_locations GROUP BY supplier_id").fetchall()][:3]
            cats = [tuple(r) for r in c.execute("SELECT id, slug FROM categories WHERE level='category' ORDER BY id LIMIT 4").fetchall()]
            self.assertGreaterEqual(len(loc), 2)
            for i in range(120):
                mid = c.execute("INSERT INTO master_products(public_product_id,canonical_name_fa,brand,status,provenance) VALUES(?,?,'اسنوا','active','real')",
                                (f"scale-{i}", f"کالای مقیاس {i}")).lastrowid
                if i % 5 == 0:
                    c.execute("INSERT INTO direct_product_profiles(master_product_id,sku,source_kind,supply_channel) VALUES(?,?,'manual',?)",
                              (mid, f"SC-{i}", rnd.choice(["retail", "organization", "both"])))
                pid = c.execute("""INSERT INTO products(slug,sku,title_fa,category_id,base_price_minor,master_product_id,is_active,provenance)
                                   VALUES(?,?,?,?,1000,?,?,'real')""", (f"scale-{i}", f"SCP-{i}", f"کالای مقیاس {i}", rnd.choice(cats)[0], mid, int(i % 17 != 0))).lastrowid
                self.ids.append(pid)
                for sid, lid in rnd.sample(loc, rnd.randint(0, 2)):
                    c.execute(f"""INSERT INTO seller_offers(product_id,supplier_id,supplier_location_id,selling_price_minor,status,provenance,channel,
                                   pricing_mode,stock_quantity,last_price_confirmed_at,last_inventory_confirmed_at)
                                  VALUES(?,?,?,?,?,'real',?,?,?,datetime('now',?),datetime('now',?))""",
                              (pid, sid, lid, rnd.randint(1, 9) * 1000, rnd.choice(["active", "active", "active", "inactive"]), rnd.choice(["retail", "both", "organization"]),
                               rnd.choice(["fixed", "bulk", "out_of_stock"]), rnd.choice([0, 5]), rnd.choice(["-1 hours", "-3 days"]), "-1 hours"))
            scope = {"enabled": True, "category_slugs": [s for _, s in cats[:2]], "supplier_ids": [loc[0][0]]}
            c.execute("DELETE FROM admin_store_settings")
            need = [r[1] for r in c.execute("PRAGMA table_info(admin_store_settings)").fetchall() if r[3] and r[4] is None and r[1] not in ("id", "value_json")]
            c.execute(f"INSERT INTO admin_store_settings(id,value_json{''.join(',' + n for n in need)}) VALUES(1,?{',1' * len(need)})", (json.dumps({"launch_policy": scope}),))

    def test_bulk_equals_single_product_rule(self):
        with self.app.app_context(), self.db.read_transaction() as c:
            self.app.config["STOREFRONT_SALES_ENABLED"] = True
            visible = launch_policy.visible_product_ids(c)
            bulk = sf.availability_map(c, self.ids)
            states = set()
            for pid in self.ids:
                offer = sf.se.eligible_offer_conn(c, pid)
                want = ("coming_soon", None) if pid not in visible else ("purchasable", int(offer["selling_price_minor"])) if offer else ("no_offer", None)
                self.assertEqual(bulk[pid], want, pid)
                states.add(want[0])
            self.assertEqual(states, {"coming_soon", "purchasable", "no_offer"})
            from app.services import price_entitlement as pe
            for wholesale, viewer in ((False, pe.PUBLIC), (True, pe.PriceViewer(platform_staff=True))):
                prices = sf.list_price_map(c, self.ids, include_wholesale=wholesale)
                self.assertTrue(prices)
                for pid in self.ids:
                    rows = [o for o in sf.offers_for(c, pid, viewer=viewer) if o["list_price_minor"] is not None]
                    self.assertEqual(prices.get(pid, {}).get("price"), min((o["list_price_minor"] for o in rows), default=None), (wholesale, pid))

    @sqlite_only
    def test_query_count_does_not_grow_with_products(self):
        with self.app.app_context(), self.db.read_transaction() as c:
            def count(ids):
                n = []
                c.set_trace_callback(n.append)
                try:
                    sf.availability_map(c, ids), sf.list_price_map(c, ids)
                finally:
                    c.set_trace_callback(None)
                return len(n)
            # Chunked helper queries may add a few statements, never one per product.
            self.assertLess(count(self.ids) - count(self.ids[:40]), 5)

    def test_large_index_answers_from_previous_while_rebuilding(self):
        with self.app.app_context(), self.db.read_transaction() as c:
            old_limit, sf.STALE_WHILE_BUILDING_FROM = sf.STALE_WHILE_BUILDING_FROM, 1
            try:
                first = sf._load(c)
                sf._CACHE["sig"] = ("changed",) + sf.se.allowed_provenance()
                holder, release = threading.Event(), threading.Event()
                t = threading.Thread(target=lambda: (sf._BUILD.acquire(), holder.set(), release.wait(5), sf._BUILD.release()))
                t.start(); holder.wait(5)
                self.assertIs(sf._load(c), first)
                release.set(); t.join()
                self.assertIsNot(sf._load(c), first)
            finally:
                sf.STALE_WHILE_BUILDING_FROM = old_limit
