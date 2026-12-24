import json
from app.core.errors import ConflictError
from app.services import launch_policy, sale_eligibility, catalog_service
from tests.base import AppTestCase


class LaunchPolicyTests(AppTestCase):
    def setUp(self):
        super().setUp()
        self.admin=self.admin_headers()
        self.sup=self.create_test_supplier()
        self.product=self.create_test_product_with_offer(self.sup['supplier_id'],self.sup['location_id'])
        with self.db.write_transaction() as c:
            c.execute("UPDATE suppliers SET provenance='real' WHERE id=?",(self.sup['supplier_id'],))
            c.execute("UPDATE seller_offers SET provenance='real',last_price_confirmed_at=datetime('now'),last_inventory_confirmed_at=datetime('now') WHERE id=?",(self.product['offer_id'],))
        self.app.config['STOREFRONT_SALES_ENABLED']=True

    def save(self,enabled=True,slugs=None,ids=None,version=0):
        return self.client.put('/api/v1/admin/launch-policy',headers=self.admin,json={
            'expected_version':version,'confirmed':True,'policy':{'enabled':enabled,
            'category_slugs':['office'] if slugs is None else slugs,
            'supplier_ids':[self.sup['supplier_id']] if ids is None else ids}})

    def test_scope_blocks_other_category_and_can_be_reversed_without_data_changes(self):
        r=self.save();self.assertEqual(r.status_code,200,r.get_json())
        with self.app.app_context(),self.db.read_transaction() as c:
            self.assertIsNotNone(sale_eligibility.eligible_offer_conn(c,self.product['product_id']))
            other=c.execute("SELECT id FROM products WHERE slug='mobile-samsung-a55'").fetchone()['id']
            with self.assertRaises(ConflictError):sale_eligibility.require_sale_eligible(c,other)
            self.assertTrue(c.execute('SELECT is_active FROM products WHERE id=?',(other,)).fetchone()['is_active'])
        self.assertEqual(self.save(enabled=False,version=1).status_code,200)
        with self.db.read_transaction() as c:self.assertIsNone(launch_policy.category_ids(c))

    def test_wrong_category_supplier_and_version_cannot_enable(self):
        self.assertEqual(self.save(slugs=['not-a-category']).status_code,422)
        self.assertEqual(self.save(ids=[]).status_code,422)
        self.assertEqual(self.save().status_code,200)
        self.assertEqual(self.save(version=0).status_code,409)
        _,user=self.new_customer()
        self.assertEqual(self.client.get('/api/v1/admin/launch-policy',headers=user).status_code,403)

    def test_descendants_allowed_and_corrupt_scope_fails_closed(self):
        r=self.save(slugs=['dept-office']);self.assertEqual(r.status_code,200,r.get_json())
        with self.db.read_transaction() as c:
            cats={r['slug']:r['id'] for r in c.execute('SELECT id,slug FROM categories')}
            self.assertIn(cats['stationery'],launch_policy.category_ids(c))
        with self.db.write_transaction() as c:
            row=c.execute('SELECT value_json FROM admin_store_settings WHERE id=1').fetchone()
            values=json.loads(row['value_json']);values['launch_policy']['category_slugs']=['invalid']
            c.execute('UPDATE admin_store_settings SET value_json=? WHERE id=1',(json.dumps(values),))
        with self.app.app_context(),self.db.read_transaction() as c:
            self.assertIsNone(sale_eligibility.eligible_offer_conn(c,self.product['product_id']))

    def test_nonselected_supplier_cannot_supply_allowed_product(self):
        other=self.create_test_supplier()
        with self.db.write_transaction() as c:c.execute("UPDATE suppliers SET provenance='real' WHERE id=?",(other['supplier_id'],))
        self.assertEqual(self.save(ids=[other['supplier_id']]).status_code,200)
        with self.app.app_context(),self.db.read_transaction() as c:
            self.assertIsNone(sale_eligibility.eligible_offer_conn(c,self.product['product_id']))
            self.assertNotIn(self.product['product_id'],launch_policy.visible_product_ids(c))

    def test_regular_settings_preserve_launch_scope(self):
        self.assertEqual(self.save().status_code,200)
        settings=self.client.get('/api/v1/admin/settings',headers=self.admin).get_json()
        r=self.client.put('/api/v1/admin/settings',headers=self.admin,json={'values':settings['values'],'expected_version':settings['row_version']})
        self.assertEqual(r.status_code,200,r.get_json())
        with self.db.read_transaction() as c:self.assertTrue(launch_policy.read(c)['enabled'])
