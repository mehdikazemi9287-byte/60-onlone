-- 0094: «سفارش عمده و مراسم» — one entry point and one case file for every non-ordinary purchase
-- (docs/specs/BULK-ORDER-SCENARIO-2026-12-07-FA.md, stage 1).
-- ADDITIVE ONLY: three new tables and their indexes. Nothing existing is altered, dropped or rewritten.
-- Prices on lines are server snapshots taken from the real buy box at submission, or entered later by staff
-- for «استعلامی» lines. A line never carries an invented price: unpriced means unit_price_minor IS NULL.
CREATE TABLE IF NOT EXISTS bulk_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tracking_code TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    organization_id INTEGER REFERENCES organizations(id),
    buyer_kind TEXT NOT NULL CHECK (buyer_kind IN ('person', 'group', 'organization')),
    group_name TEXT,
    occasion TEXT NOT NULL,
    need_date TEXT,
    city TEXT,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'submitted'
        CHECK (status IN ('submitted', 'reviewing', 'quoted', 'accepted', 'closed', 'cancelled')),
    staff_message TEXT,
    idempotency_key TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_bulk_orders_owner ON bulk_orders(user_id, id);
CREATE INDEX IF NOT EXISTS idx_bulk_orders_queue ON bulk_orders(status, id);

CREATE TABLE IF NOT EXISTS bulk_order_lines (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bulk_order_id INTEGER NOT NULL REFERENCES bulk_orders(id),
    line_no INTEGER NOT NULL,
    product_id INTEGER REFERENCES products(id),
    product_slug TEXT,
    title_fa TEXT NOT NULL,
    brand_preference TEXT,
    substitution TEXT NOT NULL DEFAULT 'same_tier' CHECK (substitution IN ('exact', 'same_tier', 'any')),
    quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 1000000),
    unit TEXT,
    price_kind TEXT NOT NULL CHECK (price_kind IN ('priced', 'tiered', 'inquiry')),
    price_source TEXT CHECK (price_source IS NULL OR price_source IN ('buy_box', 'staff')),
    offer_id INTEGER,
    unit_price_minor INTEGER CHECK (unit_price_minor IS NULL OR unit_price_minor >= 0),
    line_total_minor INTEGER CHECK (line_total_minor IS NULL OR line_total_minor >= 0),
    lead_time_days INTEGER,
    UNIQUE (bulk_order_id, line_no)
);
CREATE INDEX IF NOT EXISTS idx_bulk_order_lines_order ON bulk_order_lines(bulk_order_id, line_no);

-- Append-only timeline: who changed what, when.
CREATE TABLE IF NOT EXISTS bulk_order_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    bulk_order_id INTEGER NOT NULL REFERENCES bulk_orders(id),
    actor_user_id INTEGER NOT NULL REFERENCES users(id),
    event_type TEXT NOT NULL,
    from_status TEXT,
    to_status TEXT,
    message TEXT,
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bulk_order_events_order ON bulk_order_events(bulk_order_id, id);
