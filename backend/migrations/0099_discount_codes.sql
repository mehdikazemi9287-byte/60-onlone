-- 0097: discount codes «کد تخفیف» (personal shopping only), behind DISCOUNT_CODES_ENABLED (default off).
-- ADDITIVE ONLY: two new tables, new defaulted/nullable columns. Nothing is dropped, rewritten or deleted.
--
-- Money model (same as the existing 60Coin / recurring discounts, see quote_service.build_quote):
--   the code discount is taken off the MERCHANDISE subtotal BEFORE VAT; shipping is never discounted;
--   orders.subtotal_minor stores the discounted value, so total = subtotal + shipping + tax still holds and
--   the sale posts 4010 Sales Revenue at the net amount (no separate contra-revenue account, like 60Coin).
-- A code never applies in «پرسنل سازمان» or «سازمانی و عمده» carts: organization prices are never discounted.
-- Codes are never deleted: «غیرفعال» sets status = 'disabled' (rows have no-delete triggers).

CREATE TABLE IF NOT EXISTS discount_codes (
    id                   INTEGER PRIMARY KEY AUTOINCREMENT,
    code                 TEXT    NOT NULL UNIQUE,            -- normalized: upper-case latin, digits, '-' '_'
    kind                 TEXT    NOT NULL CHECK (kind IN ('percent', 'fixed')),
    percent_bps          INTEGER CHECK (percent_bps IS NULL OR (percent_bps > 0 AND percent_bps <= 10000)),
    amount_minor         INTEGER CHECK (amount_minor IS NULL OR amount_minor > 0),
    max_discount_minor   INTEGER CHECK (max_discount_minor IS NULL OR max_discount_minor > 0),
    min_subtotal_minor   INTEGER NOT NULL DEFAULT 0 CHECK (min_subtotal_minor >= 0),
    starts_at            TEXT,
    ends_at              TEXT,
    max_total_uses       INTEGER CHECK (max_total_uses IS NULL OR max_total_uses > 0),
    max_uses_per_user    INTEGER NOT NULL DEFAULT 1 CHECK (max_uses_per_user > 0),
    scope                TEXT    NOT NULL DEFAULT 'personal' CHECK (scope IN ('personal')),
    status               TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
    description          TEXT,
    created_by_user_id   INTEGER REFERENCES users(id),
    disabled_by_user_id  INTEGER REFERENCES users(id),
    disabled_at          TEXT,
    created_at           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at           TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    CHECK ((kind = 'percent' AND percent_bps IS NOT NULL AND amount_minor IS NULL)
        OR (kind = 'fixed' AND amount_minor IS NOT NULL AND percent_bps IS NULL))
);
CREATE INDEX IF NOT EXISTS ix_discount_codes_status ON discount_codes(status, id);

CREATE TRIGGER IF NOT EXISTS discount_codes_no_delete
BEFORE DELETE ON discount_codes
BEGIN
    SELECT RAISE(ABORT, 'discount_codes are never deleted: disable instead');
END;

-- One row per checkout attempt that carried a code. 'reserved' while the payment intent is open, 'consumed'
-- once the order exists. A reserved row whose intent failed/expired no longer counts toward the limits.
CREATE TABLE IF NOT EXISTS discount_code_redemptions (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    discount_code_id   INTEGER NOT NULL REFERENCES discount_codes(id),
    user_id            INTEGER NOT NULL REFERENCES users(id),
    payment_intent_id  INTEGER NOT NULL UNIQUE REFERENCES payment_intents(id),
    order_id           INTEGER REFERENCES orders(id),
    amount_minor       INTEGER NOT NULL CHECK (amount_minor > 0),
    status             TEXT    NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved', 'consumed')),
    created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_discount_redemptions_code ON discount_code_redemptions(discount_code_id, status);
CREATE INDEX IF NOT EXISTS ix_discount_redemptions_user ON discount_code_redemptions(discount_code_id, user_id);

CREATE TRIGGER IF NOT EXISTS discount_code_redemptions_no_delete
BEFORE DELETE ON discount_code_redemptions
BEGIN
    SELECT RAISE(ABORT, 'discount_code_redemptions is append-only: DELETE is forbidden');
END;

-- The code a customer applied to a (personal) cart, and the snapshot carried through intent -> order.
ALTER TABLE carts ADD COLUMN discount_code_id INTEGER REFERENCES discount_codes(id);
ALTER TABLE payment_intents ADD COLUMN discount_code_id INTEGER REFERENCES discount_codes(id);
ALTER TABLE payment_intents ADD COLUMN code_discount_minor INTEGER NOT NULL DEFAULT 0 CHECK (code_discount_minor >= 0);
ALTER TABLE orders ADD COLUMN discount_code_id INTEGER REFERENCES discount_codes(id);
ALTER TABLE orders ADD COLUMN code_discount_minor INTEGER NOT NULL DEFAULT 0 CHECK (code_discount_minor >= 0);
