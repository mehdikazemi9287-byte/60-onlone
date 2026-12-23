-- Stitch 075: full booth page (terms, licences, followers). Stitch 007: a shop asks for its settlement. Stitch 056: role limits.
CREATE TABLE IF NOT EXISTS shop_booth_details (
    supplier_id     INTEGER PRIMARY KEY REFERENCES suppliers(id),
    wholesale_terms TEXT,
    delivery_terms  TEXT,
    updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS shop_licences (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
    title       TEXT    NOT NULL,
    number      TEXT    NOT NULL,
    status      TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
    note        TEXT,
    decided_by  INTEGER REFERENCES users(id),
    decided_at  TEXT,
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_shop_licences_supplier ON shop_licences(supplier_id, status);
CREATE TABLE IF NOT EXISTS shop_follows (
    user_id     INTEGER NOT NULL REFERENCES users(id),
    supplier_id INTEGER NOT NULL REFERENCES suppliers(id),
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (user_id, supplier_id)
);
CREATE INDEX IF NOT EXISTS ix_shop_follows_supplier ON shop_follows(supplier_id);
CREATE TABLE IF NOT EXISTS settlement_requests (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_id  INTEGER NOT NULL REFERENCES suppliers(id),
    requested_by INTEGER NOT NULL REFERENCES users(id),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    note         TEXT,
    status       TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'declined', 'withdrawn')),
    answer       TEXT,
    handled_by   INTEGER REFERENCES users(id),
    handled_at   TEXT,
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_settlement_requests_status ON settlement_requests(status, supplier_id);
CREATE TABLE IF NOT EXISTS staff_role_limits (
    role       TEXT    NOT NULL,
    area       TEXT    NOT NULL,
    level      TEXT    NOT NULL CHECK (level IN ('view', 'off')),
    updated_by INTEGER NOT NULL REFERENCES users(id),
    updated_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (role, area)
);
