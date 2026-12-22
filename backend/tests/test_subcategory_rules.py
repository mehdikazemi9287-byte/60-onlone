"""Every department shown on the storefront must split into real subcategories (names are real catalogue rows)."""
import unittest

from app.services.catalog_structure_service import _classify

CASES = [
    ("books-stationery", "ماژیک نقاشی 12 رنگ مقوائی آریا ( نازک نویس )", "markers"),
    ("books-stationery", "پاستل 36 رنگ کیفی پلاستیکی", "pastel"),
    ("books-stationery", "مداد مشکی گرد متالیک لیوانی آریا", "pencils"),
    ("books-stationery", "جامدادی آریا", "accessories"),
    ("books-stationery", "لیوان آبخوری آریا", "accessories"),
    ("books-stationery", "خمیر ژل اسلایم 150 گرم", "slime"),
    ("books-stationery", "رنگ انگشتی 8 رنگ با ابزار و رول نقاشی آریا", "finger-paint"),
    ("books-stationery", "رول نقاشی پشت چسبدار 20 سانتی متری", "misc"),
    ("books-stationery", "خودکار 0.7 آبی آریا", "pens"),
    ("home-kitchen", "مایع لباسشویی مشکین شوی 1300 گرمی", "laundry"),
    ("home-kitchen", "اسپری پاک کننده گاز و فر 700 گرمی", "surface-cleaners"),
    ("beauty-health", "مایع دستشویی رزآبی ( شفاف ) 2000 گرمی", "hand-wash"),
    ("beauty-health", "سشوار برس‌دار هیسکا مدل H5257", "hair-care"),
    ("small-appliances", "کتری برقی سارینا مدل SA-105", "kitchen"),
]


class SubcategoryRulesTest(unittest.TestCase):
    def test_product_lands_in_its_subcategory(self):
        for category, name, expected in CASES:
            with self.subTest(name=name):
                sub, _ = _classify(category, name)
                self.assertEqual(sub and sub[0], expected)


if __name__ == "__main__":
    unittest.main()
