"""Official brand logos: only approved media, only real storefront brands. Synthetic TEST ONLY fixtures."""
import base64, io, os
from unittest import mock
from PIL import Image
from tests.base import AppTestCase
from app.services import storefront_service

BRANDS = [{'name': '[TEST ONLY] برند', 'product_count': 3, 'image_url': None, 'logo_url': None}]


class BrandLogoTests(AppTestCase):
    def setUp(self):
        super().setUp(); self.h = self.admin_headers(); self.app.config['MEDIA_ROOT'] = os.path.join(self.tmpdir, 'media')

    def media(self, publish=True, color=(0, 200, 0)):
        f = io.BytesIO(); Image.new('RGB', (32, 24), color).save(f, 'PNG')
        a = self.client.post('/api/v1/admin/media', headers=self.h, json={'name': '[TEST ONLY].png', 'alt_text': '[TEST ONLY] logo',
                             'source_reference': 'synthetic fixture', 'data_base64': base64.b64encode(f.getvalue()).decode()}).get_json()['asset']
        if publish:
            a = self.client.post('/api/v1/admin/media/' + a['id'] + '/publish', headers=self.h,
                                 json={'expected_version': a['row_version'], 'reason': 'TEST ONLY review'}).get_json()['asset']
        return a

    def put(self, name, url):
        return self.client.put('/api/v1/admin/catalog/brand-logos', headers=self.h, json={'name': name, 'logo_url': url, 'reason': 'TEST ONLY logo'})

    def test_logo_lifecycle(self):
        _, ch = self.new_customer()
        self.assertEqual(self.client.get('/api/v1/admin/catalog/brand-logos', headers=ch).status_code, 403)
        a = self.media()
        with mock.patch.object(storefront_service, 'brands', wraps=storefront_service.brands) as real:
            real.side_effect = lambda c: [dict(b, logo_url=(c.execute('SELECT logo_url FROM brand_logos WHERE brand_name=?', (b['name'],)).fetchone() or {'logo_url': None})['logo_url']) for b in BRANDS]
            self.assertEqual(self.put('برند ساختگی', a['url']).status_code, 404)  # not a real storefront brand
            self.assertEqual(self.put(BRANDS[0]['name'], 'https://example.com/logo.png').status_code, 422)
            self.assertEqual(self.put(BRANDS[0]['name'], self.media(publish=False, color=(5, 5, 5))['url']).status_code, 409)
            r = self.put(BRANDS[0]['name'], a['url']); self.assertEqual(r.status_code, 200, r.get_json())
            items = self.client.get('/api/v1/admin/catalog/brand-logos', headers=self.h).get_json()['items']
            self.assertEqual(items[0]['logo_url'], a['url'])
            arch = self.client.post('/api/v1/admin/media/' + a['id'] + '/archive', headers=self.h, json={'expected_version': a['row_version'], 'reason': 'TEST ONLY'})
            self.assertEqual(arch.status_code, 409)
            self.assertEqual(self.put(BRANDS[0]['name'], '').get_json()['brand']['logo_url'], None)
        with self.db.read_transaction() as c:
            self.assertEqual(c.execute('SELECT COUNT(*) FROM brand_logos').fetchone()[0], 1)  # cleared, never deleted
            self.assertEqual(c.execute("SELECT COUNT(*) FROM audit_logs WHERE action='brand_logo.updated'").fetchone()[0], 2)

    def test_storefront_brands_carry_logo_url(self):
        r = self.client.get('/api/v1/storefront/brands'); self.assertEqual(r.status_code, 200)
        for b in r.get_json()['items']:
            self.assertIn('logo_url', b)
