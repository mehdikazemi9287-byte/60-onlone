-- Quantity tiers and staff handling for organization orders. Additive only.
ALTER TABLE buying_levels ADD COLUMN min_qty INTEGER NOT NULL DEFAULT 1 CHECK(min_qty>0);
ALTER TABLE buying_orders ADD COLUMN status TEXT NOT NULL DEFAULT 'new';
ALTER TABLE buying_orders ADD COLUMN staff_note TEXT;
ALTER TABLE buying_orders ADD COLUMN handled_by INTEGER;
ALTER TABLE buying_orders ADD COLUMN updated_at TEXT;
