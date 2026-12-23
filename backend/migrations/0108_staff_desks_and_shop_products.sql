-- Staff members get their own account from an invitation link; shops send new products; approvers send work back.
CREATE TABLE IF NOT EXISTS staff_invites (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash  TEXT    NOT NULL UNIQUE,
    full_name   TEXT    NOT NULL,
    phone       TEXT    NOT NULL,
    roles_json  TEXT    NOT NULL DEFAULT '[]',
    user_id     INTEGER REFERENCES users(id),
    is_reset    INTEGER NOT NULL DEFAULT 0 CHECK (is_reset IN (0, 1)),
    created_by  INTEGER NOT NULL REFERENCES users(id),
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    expires_at  TEXT    NOT NULL,
    accepted_at TEXT,
    revoked_at  TEXT
);
CREATE INDEX IF NOT EXISTS ix_staff_invites_phone ON staff_invites(phone);
CREATE TABLE IF NOT EXISTS staff_logins (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    phone   TEXT    NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS catalog_work_returns (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    master_product_id INTEGER NOT NULL REFERENCES master_products(id),
    note              TEXT    NOT NULL CHECK (length(note) BETWEEN 3 AND 1000),
    returned_by       INTEGER NOT NULL REFERENCES users(id),
    returned_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    fixed_by          INTEGER REFERENCES users(id),
    fixed_at          TEXT
);
CREATE INDEX IF NOT EXISTS ix_catalog_work_returns_open ON catalog_work_returns(master_product_id, fixed_at);
CREATE TABLE IF NOT EXISTS seller_product_submissions (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_id       INTEGER NOT NULL REFERENCES suppliers(id),
    submitted_by      INTEGER NOT NULL REFERENCES users(id),
    title_fa          TEXT    NOT NULL,
    brand             TEXT    NOT NULL,
    model             TEXT,
    category_slug     TEXT    NOT NULL,
    unit              TEXT    NOT NULL,
    description_fa    TEXT,
    specs_json        TEXT    NOT NULL DEFAULT '{}',
    media_json        TEXT    NOT NULL DEFAULT '[]',
    price_minor       INTEGER NOT NULL CHECK (price_minor > 0),
    stock_quantity    INTEGER NOT NULL CHECK (stock_quantity >= 0),
    status            TEXT    NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'needs_changes', 'approved', 'rejected')),
    review_note       TEXT,
    reviewed_by       INTEGER REFERENCES users(id),
    reviewed_at       TEXT,
    master_product_id INTEGER REFERENCES master_products(id),
    row_version       INTEGER NOT NULL DEFAULT 1,
    created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_seller_product_submissions_status ON seller_product_submissions(status, id);
CREATE INDEX IF NOT EXISTS ix_seller_product_submissions_supplier ON seller_product_submissions(supplier_id, id);
