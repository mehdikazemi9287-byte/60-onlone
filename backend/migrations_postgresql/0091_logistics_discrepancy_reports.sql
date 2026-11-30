-- PostgreSQL twin of migrations/0091_logistics_discrepancy_reports.sql, generated with backend/_gen_pg_migrations.py convert()

-- 0091: waybill/delivery discrepancy reports (صورت‌جلسهٔ مغایرت تحویل بارنامه) — Stitch wave 3 logistics.
-- ADDITIVE ONLY: two new tables. Nothing is dropped, renamed or rewritten.
-- A report belongs to one real shipment (logistics_shipments). Each line points at a real fulfillment
-- order item; the ordered quantity and unit price are copied from that item by the server, never from the client.
CREATE TABLE IF NOT EXISTS logistics_discrepancy_reports (
    id                   BIGSERIAL PRIMARY KEY,
    report_number        TEXT    NOT NULL UNIQUE,
    shipment_id          INTEGER NOT NULL REFERENCES logistics_shipments(id),
    order_id             INTEGER NOT NULL REFERENCES orders(id),
    supplier_id          INTEGER NOT NULL REFERENCES suppliers(id),
    status               TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
    note                 TEXT    NOT NULL DEFAULT '',
    resolution           TEXT,
    idempotency_key      TEXT    NOT NULL UNIQUE,
    request_hash         TEXT    NOT NULL,
    created_by_user_id   INTEGER REFERENCES users(id),
    resolved_by_user_id  INTEGER REFERENCES users(id),
    created_at           TEXT    NOT NULL,
    updated_at           TEXT    NOT NULL,
    resolved_at          TEXT
);
CREATE INDEX IF NOT EXISTS idx_ldr_shipment ON logistics_discrepancy_reports(shipment_id);
CREATE INDEX IF NOT EXISTS idx_ldr_created ON logistics_discrepancy_reports(created_at);

CREATE TABLE IF NOT EXISTS logistics_discrepancy_lines (
    id                   BIGSERIAL PRIMARY KEY,
    report_id            INTEGER NOT NULL REFERENCES logistics_discrepancy_reports(id),
    fo_item_id           INTEGER NOT NULL REFERENCES fulfillment_order_items(id),
    product_id           INTEGER NOT NULL REFERENCES products(id),
    title_fa             TEXT    NOT NULL,
    ordered_qty          INTEGER NOT NULL CHECK (ordered_qty > 0),
    delivered_qty        INTEGER NOT NULL CHECK (delivered_qty >= 0),
    damaged_qty          INTEGER NOT NULL DEFAULT 0 CHECK (damaged_qty >= 0),
    unit_price_minor     INTEGER NOT NULL CHECK (unit_price_minor >= 0),
    reason               TEXT    NOT NULL CHECK (reason IN ('none','shortage','damaged','wrong_item','overage')),
    note                 TEXT    NOT NULL DEFAULT '',
    UNIQUE (report_id, fo_item_id)
);
CREATE INDEX IF NOT EXISTS idx_ldl_report ON logistics_discrepancy_lines(report_id);
