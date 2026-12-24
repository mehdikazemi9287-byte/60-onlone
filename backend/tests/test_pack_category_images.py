"""Dedicated pack/category images: only approved uploaded media, empty keeps the old fallback.
All images here are synthetic TEST ONLY fixtures generated in memory."""
import base64, io, os, uuid
from PIL import Image
from tests.base import AppTestCase
from app.services import storefront_service


class PackCategoryImageTests(AppTestCase):
    def setUp(self):
        super().setUp(); self.h = self.admin_headers(); self.app.config['MEDIA_ROOT'] = os.path.join(self.tmpdir, 'media')

    def media(self, publish=True, color=(0, 0, 255)):
        f = io.BytesIO(); Image.new('RGB', (32, 24), color).save(f, 'PNG')
        r = self.client.post('/api/v1/admin/media', headers=self.h, json={'name': '[TEST ONLY].png', 'alt_text': '[TEST ONLY] cover',
                             'source_reference': 'synthetic fixture', 'data_base64': base64.b64encode(f.getvalue()).decode()})
        a = r.get_json()['asset']
        if publish:
            a = self.client.post('/api/v1/admin/media/' + a['id'] + '/publish', headers=self.h,
                                 json={'expected_version': a['row_version'], 'reason': 'TEST ONLY review'}).get_json()['asset']
        return a

    def pack(self, **extra):
        r = self.client.post('/api/v1/admin/packs', headers=self.h, json={'slug': 'test-img-' + uuid.uuid4().hex[:6], 'title_fa': '[TEST ONLY] سبد',
                             'kind': 'custom', 'audience': 'household', 'purpose_fa': 'آزمون', **extra})
        return r

    def test_pack_image_set_validated_and_cleared(self):
        r = self.pack(); self.assertEqual(r.status_code, 200, r.get_json()); p = r.get_json()['pack']
        self.assertIsNone(p['cover_image_url'])
        put = lambda v: self.client.put(f"/api/v1/admin/packs/{p['id']}", headers={**self.h, 'Idempotency-Key': uuid.uuid4().hex}, json={'image_url': v})
        self.assertEqual(put('https://example.com/x.jpg').status_code, 422)  # external/invented URL refused
        private = self.media(publish=False, color=(1, 2, 3))
        self.assertEqual(put(private['url']).status_code, 409)  # not yet approved
        a = self.media()
        r = put(a['url']); self.assertEqual(r.status_code, 200, r.get_json()); self.assertEqual(r.get_json()['pack']['cover_image_url'], a['url'])
        # media in use as a cover cannot be archived
        r = self.client.post('/api/v1/admin/media/' + a['id'] + '/archive', headers=self.h, json={'expected_version': a['row_version'], 'reason': 'TEST ONLY'})
        self.assertEqual(r.status_code, 409)
        r = put(''); self.assertEqual(r.status_code, 200); self.assertIsNone(r.get_json()['pack']['cover_image_url'])

    def test_category_image_edit_bumps_version_and_reaches_taxonomy(self):
        c = self.client.post('/api/v1/admin/catalog/categories', headers=self.h, json={'slug': 'test-img-root', 'name_fa': '[TEST ONLY] دسته',
                             'level': 'department', 'parent_id': None, 'sort_order': 1, 'reason': 'TEST ONLY create'}).get_json()['category']
        self.assertIsNone(c['image_url'])
        patch = lambda cat, v: self.client.patch(f"/api/v1/admin/catalog/categories/{cat['id']}", headers=self.h, json={
            'name_fa': cat['name_fa'], 'parent_id': None, 'sort_order': 1, 'expected_version': cat['admin_row_version'], 'reason': 'TEST ONLY image', 'image_url': v})
        self.assertEqual(patch(c, '/uploads/fake.png').status_code, 422)
        a = self.media(color=(9, 9, 9))
        r = patch(c, a['url']); self.assertEqual(r.status_code, 200, r.get_json()); new = r.get_json()['category']
        self.assertEqual(new['image_url'], a['url']); self.assertEqual(new['admin_row_version'], c['admin_row_version'] + 1)
        self.assertEqual(patch(c, '').status_code, 409)  # stale version after image-only change
        with self.db.read_transaction() as conn:
            cats = storefront_service._load(conn)['cats']
        self.assertEqual(cats[c['id']]['image_url'], a['url'])
        r = patch(new, ''); self.assertEqual(r.status_code, 200); self.assertIsNone(r.get_json()['category']['image_url'])
