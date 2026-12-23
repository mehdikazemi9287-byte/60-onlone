-- Offline only. Hides every test good and test price; rows are kept.
UPDATE test_catalog_state SET enabled = 0;
UPDATE products SET is_active = 0 WHERE master_product_id IN (SELECT master_product_id FROM test_catalog WHERE kind = 'good');
