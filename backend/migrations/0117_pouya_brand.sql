-- The owner's Pouya Protein lists (gosaleh.pdf, gosfand.pdf, morgh.pdf; docs/audits/catalog-import-20261006) carry only
-- code and name, so these 167 goods were stored without a brand and nobody could find them by «پویا پروتئین».
-- The brand comes from the recorded issuer of each supplier code. Only empty brands are filled; nothing else changes.
UPDATE master_products
SET brand = 'پویا پروتئین'
WHERE (brand IS NULL OR brand = '')
  AND id IN (SELECT i.master_product_id FROM product_identifiers_legacy i
             WHERE i.identifier_type = 'SUPPLIER_SKU' AND i.issuer = 'پویا پروتئین' AND i.is_active = 1);
