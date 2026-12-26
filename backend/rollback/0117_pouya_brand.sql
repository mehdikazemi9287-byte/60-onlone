-- Offline only. Empties the brand again on the goods that carry a Pouya supplier code.
UPDATE master_products SET brand = NULL
WHERE brand = 'پویا پروتئین'
  AND id IN (SELECT i.master_product_id FROM product_identifiers_legacy i
             WHERE i.identifier_type = 'SUPPLIER_SKU' AND i.issuer = 'پویا پروتئین');
