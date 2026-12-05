-- 0093: Stitch 80 «احراز هویت حقوقی و استعلام بهای رسمی سازمانی» — extra optional fields on the public business application.
-- ADDITIVE ONLY: new nullable columns on b2b_applications. Nothing existing is altered, dropped or rewritten.
-- Documents upload is NOT part of this migration (no file storage for applications yet; shown as «به‌زودی»).
ALTER TABLE b2b_applications ADD COLUMN economic_code TEXT;
ALTER TABLE b2b_applications ADD COLUMN registration_no TEXT;
ALTER TABLE b2b_applications ADD COLUMN postal_code TEXT;
ALTER TABLE b2b_applications ADD COLUMN address TEXT;
ALTER TABLE b2b_applications ADD COLUMN sector TEXT;
ALTER TABLE b2b_applications ADD COLUMN payment_preference TEXT;
ALTER TABLE b2b_applications ADD COLUMN rfq_items_json TEXT;
