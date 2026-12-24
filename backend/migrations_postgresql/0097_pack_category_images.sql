-- PostgreSQL twin of migrations/0097_pack_category_images.sql
-- 0097: dedicated display image for packs and categories. ADDITIVE ONLY: two nullable columns.
-- Value is either NULL (keep the current fallback) or '/api/v1/media/<id>' of an admin-approved public media asset.
-- Nothing existing is altered, dropped or rewritten; no image is invented.
ALTER TABLE packs ADD COLUMN image_url TEXT;
ALTER TABLE categories ADD COLUMN image_url TEXT;
