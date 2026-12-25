-- Owner-defined tables (2026-12-23): group-purchase discount tiers with payer roles, and club rewards, missions and wheel.
-- No percentage or prize is seeded: the owner enters them in the panel.
CREATE TABLE IF NOT EXISTS discount_payers (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    title      TEXT    NOT NULL UNIQUE,
    is_active  INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
INSERT INTO discount_payers (title) VALUES ('شصت‌آنلاین'), ('فروشنده'), ('سازمان خریدار');
CREATE TABLE IF NOT EXISTS group_discount_tiers (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    min_units   INTEGER NOT NULL CHECK (min_units > 0),
    percent_bps INTEGER NOT NULL CHECK (percent_bps BETWEEN 1 AND 9900),
    starts_at   TEXT,
    ends_at     TEXT,
    is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    updated_by  INTEGER REFERENCES users(id),
    updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS group_discount_tier_payers (
    tier_id   INTEGER NOT NULL REFERENCES group_discount_tiers(id),
    payer_id  INTEGER NOT NULL REFERENCES discount_payers(id),
    share_bps INTEGER NOT NULL CHECK (share_bps BETWEEN 0 AND 10000),
    PRIMARY KEY (tier_id, payer_id)
);
-- Snapshot taken when the organiser locks the group: a later edit of the table never changes a group already locked.
CREATE TABLE IF NOT EXISTS group_order_discounts (
    group_order_id INTEGER PRIMARY KEY REFERENCES staff_group_orders(id),
    tier_id        INTEGER NOT NULL REFERENCES group_discount_tiers(id),
    units          INTEGER NOT NULL,
    percent_bps    INTEGER NOT NULL,
    payers_json    TEXT    NOT NULL,
    created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS group_share_lines (
    member_id  INTEGER NOT NULL REFERENCES staff_group_order_members(id),
    product_id INTEGER NOT NULL REFERENCES products(id),
    quantity   INTEGER NOT NULL CHECK (quantity > 0),
    PRIMARY KEY (member_id, product_id)
);
CREATE TABLE IF NOT EXISTS group_discount_uses (
    payment_intent_id INTEGER PRIMARY KEY REFERENCES payment_intents(id),
    member_id         INTEGER NOT NULL REFERENCES staff_group_order_members(id),
    amount_minor      INTEGER NOT NULL CHECK (amount_minor > 0),
    order_id          INTEGER UNIQUE REFERENCES orders(id),
    created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_group_discount_uses_member ON group_discount_uses(member_id);
CREATE TABLE IF NOT EXISTS group_discount_costs (
    order_id     INTEGER NOT NULL REFERENCES orders(id),
    payer_id     INTEGER NOT NULL REFERENCES discount_payers(id),
    amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
    PRIMARY KEY (order_id, payer_id)
);
CREATE TABLE IF NOT EXISTS club_settings (
    id             INTEGER PRIMARY KEY CHECK (id = 1),
    wheel_on       INTEGER NOT NULL DEFAULT 0 CHECK (wheel_on IN (0, 1)),
    spins_per_day  INTEGER NOT NULL DEFAULT 1 CHECK (spins_per_day BETWEEN 1 AND 20),
    min_orders     INTEGER NOT NULL DEFAULT 0 CHECK (min_orders BETWEEN 0 AND 1000),
    blank_weight   INTEGER NOT NULL DEFAULT 0 CHECK (blank_weight BETWEEN 0 AND 1000000)
);
INSERT INTO club_settings (id) VALUES (1);
CREATE TABLE IF NOT EXISTS club_rewards (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    title          TEXT    NOT NULL,
    description    TEXT    NOT NULL DEFAULT '',
    kind           TEXT    NOT NULL CHECK (kind IN ('item', 'coins')),
    coins_amount   INTEGER CHECK (coins_amount IS NULL OR coins_amount > 0),
    image_url      TEXT,
    stock          INTEGER CHECK (stock IS NULL OR stock >= 0),
    per_user_limit INTEGER CHECK (per_user_limit IS NULL OR per_user_limit > 0),
    cost_coins     INTEGER CHECK (cost_coins IS NULL OR cost_coins > 0),
    wheel_weight   INTEGER NOT NULL DEFAULT 0 CHECK (wheel_weight BETWEEN 0 AND 1000000),
    is_active      INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
    updated_by     INTEGER REFERENCES users(id),
    updated_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    CHECK ((kind = 'coins') = (coins_amount IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS club_missions (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    title      TEXT    NOT NULL,
    metric     TEXT    NOT NULL CHECK (metric IN ('orders', 'spend', 'reviews')),
    target     INTEGER NOT NULL CHECK (target > 0),
    reward_id  INTEGER NOT NULL REFERENCES club_rewards(id),
    starts_at  TEXT    NOT NULL,
    ends_at    TEXT    NOT NULL,
    is_active  INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0, 1)),
    updated_by INTEGER REFERENCES users(id),
    updated_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    CHECK (ends_at > starts_at)
);
CREATE TABLE IF NOT EXISTS club_wins (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id),
    reward_id  INTEGER NOT NULL REFERENCES club_rewards(id),
    title      TEXT    NOT NULL,
    source     TEXT    NOT NULL CHECK (source IN ('coins', 'wheel', 'mission')),
    request_id TEXT    NOT NULL UNIQUE,
    status     TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'delivered', 'cancelled')),
    note       TEXT,
    handled_by INTEGER REFERENCES users(id),
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    handled_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_club_wins_user ON club_wins(user_id, reward_id);
CREATE INDEX IF NOT EXISTS idx_club_wins_status ON club_wins(status, id);
CREATE TABLE IF NOT EXISTS club_spins (
    user_id    INTEGER NOT NULL REFERENCES users(id),
    day        TEXT    NOT NULL,
    n          INTEGER NOT NULL,
    win_id     INTEGER REFERENCES club_wins(id),
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (user_id, day, n)
);
