"""Performance regressions with isolated synthetic AppTestCase data only."""
from unittest.mock import patch
from tests.base import AppTestCase, sqlite_only
from app.services import sale_eligibility as eligibility


class CatalogPerformanceTest(AppTestCase):
    def test_batch_matches_single_offer_policy_and_bounded_query_count(self):
        ids = [r['id'] for r in self.db.query('SELECT id FROM products')]
        with self.app.app_context():
            expected = {pid: eligibility.eligible_offer_db(self.db, pid) for pid in ids}
            with patch.object(self.db, 'read_transaction', wraps=self.db.read_transaction) as tx:
                actual = eligibility.eligible_offers_db(self.db, ids + ids)
            self.assertEqual(tx.call_count, 1)          # one transaction for the whole page
            for pid, row in expected.items():
                if row is None:
                    self.assertNotIn(pid, actual)
                    continue
                self.assertEqual({k: actual[pid][k] for k in row.keys()}, dict(row))

    def test_batch_equals_single_path_with_real_sales_rules(self):
        """Many offers, launch scope off / on / wrong supplier: the batch gives exactly the single-product answer,
        and never falls back to one lookup per product."""
        from app.services import launch_policy
        suppliers = [self.create_test_supplier() for _ in range(3)]
        made = [self.create_test_product_with_offer(s['supplier_id'], s['location_id'], price_minor=100_000 + 1_000 * n)
                for n, s in enumerate(suppliers * 3)]
        first = made[0]['product_id']
        with self.db.write_transaction() as c:
            c.execute("UPDATE suppliers SET provenance='test'")
            c.execute("UPDATE seller_offers SET provenance='test',channel='both',pricing_mode='fixed',"
                      "last_price_confirmed_at=CURRENT_TIMESTAMP,last_inventory_confirmed_at=CURRENT_TIMESTAMP")
            c.execute("UPDATE seller_offers SET product_id=? WHERE id IN (?,?)", (first, made[1]['offer_id'], made[2]['offer_id']))
            c.execute("UPDATE seller_offers SET selling_price_minor=100000 WHERE id=?", (made[2]['offer_id'],))  # tie on price
            c.execute("UPDATE seller_offers SET stock_quantity=0 WHERE id=?", (made[3]['offer_id'],))
        ids = [r['id'] for r in self.db.query('SELECT id FROM products')]
        slug = self.db.query_one('SELECT c.slug FROM products p JOIN categories c ON c.id=p.category_id WHERE p.id=?', (first,))['slug']
        self.app.config.update(TEST_SALES_OVERRIDE=False, COMMERCE_TEST_MODE=True)
        scopes = [None, {"enabled": False, "category_slugs": [], "supplier_ids": []},
                  {"enabled": True, "category_slugs": [slug], "supplier_ids": [suppliers[1]['supplier_id']]},
                  {"enabled": True, "category_slugs": [slug], "supplier_ids": [999999]},
                  {"enabled": True, "category_slugs": ["no-such"], "supplier_ids": [suppliers[0]['supplier_id']]}]
        sizes = []
        for scope in scopes:
            real = launch_policy.read
            with self.app.app_context(), patch.object(launch_policy, 'read', (lambda conn, s=scope: s) if scope else real):
                single = {pid: dict(o) for pid in ids if (o := eligibility.eligible_offer_db(self.db, pid)) is not None}
                with patch.object(eligibility, 'eligible_offer_conn', side_effect=AssertionError('N+1 regression')):
                    batch = eligibility.eligible_offers_db(self.db, ids)
            self.assertEqual({p: {k: v for k, v in dict(o).items() if k != 'product_id'} for p, o in batch.items()}, single)
            sizes.append(len(batch))
        self.assertGreater(sizes[0], 3)
        self.assertGreater(sizes[2], 0)
        self.assertLess(sizes[2], sizes[0])
        self.assertEqual(sizes[3:], [0, 0])

    def test_disabled_sales_does_not_query_offers(self):
        self.app.config.update(TEST_SALES_OVERRIDE=False, STOREFRONT_SALES_ENABLED=False, COMMERCE_TEST_MODE=False)
        with self.app.app_context(), patch.object(self.db, 'query', wraps=self.db.query) as query:
            self.assertEqual(eligibility.eligible_offers_db(self.db, [1, 2]), {})
            self.assertEqual(query.call_count, 0)

    def test_listing_does_not_call_single_product_offer_lookup(self):
        with patch.object(eligibility, 'eligible_offer_db', side_effect=AssertionError('N+1 regression')):
            response = self.client.get('/api/v1/products?page_size=5')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.get_json()['items']), 5)

    def test_offer_policy_preserves_freshness_channel_and_stock(self):
        supplier = self.create_test_supplier()
        product = self.create_test_product_with_offer(supplier['supplier_id'], supplier['location_id'])
        pid, oid = product['product_id'], product['offer_id']
        self.app.config.update(TEST_SALES_OVERRIDE=False, COMMERCE_TEST_MODE=True)
        with self.db.write_transaction() as c:
            c.execute("UPDATE suppliers SET provenance='test' WHERE id=?", (supplier['supplier_id'],))
            c.execute("UPDATE seller_offers SET provenance='test',channel='both',pricing_mode='fixed',last_price_confirmed_at=CURRENT_TIMESTAMP,last_inventory_confirmed_at=CURRENT_TIMESTAMP WHERE id=?", (oid,))
        with self.app.app_context():
            single = eligibility.eligible_offer_db(self.db, pid)
            batch = eligibility.eligible_offers_db(self.db, [pid])
            self.assertIsNotNone(single)
            self.assertEqual(batch[pid]['id'], single['id'])
            self.app.config.update(COMMERCE_TEST_MODE=False, STOREFRONT_SALES_ENABLED=True)
            self.assertEqual(eligibility.eligible_offers_db(self.db, [pid]), {})
            self.app.config.update(COMMERCE_TEST_MODE=True)
            for update in ["last_price_confirmed_at='2000-01-01'", "last_price_confirmed_at=CURRENT_TIMESTAMP,channel='organization'", "channel='both',stock_quantity=0"]:
                with self.db.write_transaction() as c:
                    c.execute('UPDATE seller_offers SET ' + update + ' WHERE id=?', (oid,))
                self.assertIsNone(eligibility.eligible_offer_db(self.db, pid))
                self.assertEqual(eligibility.eligible_offers_db(self.db, [pid]), {})

    @sqlite_only
    def test_storefront_tiers_are_batched_and_org_prices_stay_private(self):
        from app.services import storefront_service as storefront
        from app.services import product_channel_policy as policy
        suppliers = [self.create_test_supplier() for _ in range(3)]
        products = [self.create_test_product_with_offer(supplier['supplier_id'], supplier['location_id']) for supplier in suppliers]
        pid = products[0]['product_id']
        self.app.config.update(TEST_SALES_OVERRIDE=False, COMMERCE_TEST_MODE=True)
        with self.db.write_transaction() as c:
            for supplier in suppliers:
                c.execute("UPDATE suppliers SET provenance='test' WHERE id=?", (supplier['supplier_id'],))
            for product in products:
                oid = product['offer_id']
                c.execute("UPDATE seller_offers SET product_id=?,provenance='test',channel='both',pricing_mode='fixed',last_price_confirmed_at=CURRENT_TIMESTAMP,last_inventory_confirmed_at=CURRENT_TIMESTAMP WHERE id=?", (pid, oid))
                for channel in ('retail', 'organization'):
                    c.execute("INSERT INTO offer_price_tiers(offer_id,channel,min_qty,unit_price_minor,confirmed_at) VALUES(?,?,1,100,CURRENT_TIMESTAMP)", (oid, channel))
        queries = []
        with self.app.app_context(), self.db.read_transaction() as c:
            c.set_trace_callback(queries.append)
            offers = storefront.offers_for(c, pid)
            c.set_trace_callback(None)
            self.assertEqual(len(offers), 3)
            self.assertTrue(all(len(o['tiers']['retail']) == 1 for o in offers))
            self.assertTrue(all(o['tiers']['organization'] == [] for o in offers))
        self.assertEqual(sum('FROM offer_price_tiers WHERE offer_id IN' in ' '.join(query.split()) for query in queries), 1)
