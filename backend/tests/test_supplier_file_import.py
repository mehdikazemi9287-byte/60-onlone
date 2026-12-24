import base64
import io
import unittest
from openpyxl import Workbook
from app.core.errors import ValidationError
from app.services.supplier_file_import import parse
from tests.base import AppTestCase


def encoded(text):
    return base64.b64encode(text.encode()).decode()


class FileParserTests(unittest.TestCase):
    def test_csv_identifiers_money_and_blank_lines_preserve_values(self):
        rows = parse('prices.csv', encoded('barcode,selling_price_minor,stock_quantity\n\n001234,9007199254740995,۱۲\n'))
        self.assertEqual(rows[0]['barcode'], '001234')
        self.assertEqual(rows[0]['selling_price_minor'], '9007199254740995')
        self.assertEqual(rows[0]['_source_line'], 3)

    def test_xlsx_rejects_formulas_and_numeric_identifiers(self):
        for value in ('=1+2', 1234):
            book = Workbook();sheet = book.active
            sheet.append(['barcode', 'selling_price_minor', 'stock_quantity'])
            sheet.append([value, 100, 2]);out = io.BytesIO();book.save(out);book.close()
            with self.assertRaises(ValidationError):parse('file.xlsx', base64.b64encode(out.getvalue()).decode())

    def test_bad_headers_file_size_and_row_count(self):
        for text in ('barcode,barcode\nx,y', 'barcode,selling_price_minor\na,10',
                     'barcode,selling_price_minor,stock_quantity\n' + 'a,10,2\n'*501):
            with self.assertRaises(ValidationError):parse('file.csv', encoded(text))
        with self.assertRaises(ValidationError):parse('file.csv', 'A'*3000000)
        with self.assertRaises(ValidationError):parse('file.xlsm', encoded('x'))


class FileImportAPITests(AppTestCase):
    url = '/api/v1/supplier/catalog/file-import'

    def test_preview_rolls_back_then_confirm_records_review_queue(self):
        sup = self.create_test_supplier()
        body = {'filename':'new.csv','content_base64':encoded('supplier_sku,selling_price_minor,stock_quantity\nNEW-TEST,1000,2\n'),
                'supplier_location_id':sup['location_id'],'dry_run':True}
        def snapshot():
            with self.db.read_transaction() as conn:
                return {t:[dict(r) for r in conn.execute('SELECT * FROM '+t)] for t in
                        ('supplier_catalog_import_batches','supplier_catalog_import_rows','identity_resolution_queue','seller_offers')}
        before = snapshot()
        response = self.client.post(self.url,json=body,headers=sup['headers'])
        self.assertEqual(response.status_code,200,response.get_json())
        self.assertEqual(response.get_json()['queued_for_review'],1)
        self.assertIsNone(response.get_json()['batch_id'])
        self.assertEqual(snapshot(),before)
        body['dry_run']=False
        self.assertEqual(self.client.post(self.url,json=body,headers=sup['headers']).status_code,422)
        body['confirmed']=True
        response=self.client.post(self.url,json=body,headers=sup['headers'])
        self.assertEqual(response.status_code,201,response.get_json())
        self.assertEqual(response.get_json()['queued_for_review'],1)
        self.assertEqual(snapshot()['seller_offers'],before['seller_offers'])

    def test_foreign_branch_and_guest_rejected(self):
        a,b=self.create_test_supplier(),self.create_test_supplier()
        body={'filename':'a.csv','content_base64':encoded('supplier_sku,selling_price_minor,stock_quantity\nA,100,1\n'),
              'supplier_location_id':b['location_id'],'dry_run':True}
        self.assertEqual(self.client.post(self.url,json=body).status_code,401)
        self.assertEqual(self.client.post(self.url,json=body,headers=a['headers']).status_code,422)
