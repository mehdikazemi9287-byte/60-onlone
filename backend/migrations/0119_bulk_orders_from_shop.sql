-- «درخواست خرید عمده از این غرفه» (spec 2026-12-25, section 5): the case remembers which booth it came from. Additive only.
ALTER TABLE bulk_orders ADD COLUMN shop_supplier_id INTEGER REFERENCES suppliers(id);
