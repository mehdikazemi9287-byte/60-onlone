-- Stitch: timed home campaigns, server error log + alert rules, own fleet + delivery proof, product questions, certificates and 360 view.
CREATE TABLE IF NOT EXISTS site_campaigns (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    title        TEXT    NOT NULL,
    body         TEXT    NOT NULL DEFAULT '',
    button_label TEXT    NOT NULL DEFAULT 'مشاهده',
    link         TEXT    NOT NULL,
    image_url    TEXT    NOT NULL,
    starts_at    TEXT    NOT NULL,
    ends_at      TEXT    NOT NULL,
    is_live      INTEGER NOT NULL DEFAULT 0 CHECK (is_live IN (0, 1)),
    created_by   INTEGER REFERENCES users(id),
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    CHECK (ends_at > starts_at)
);
-- One row per distinct server error. No message text and no request data: they can hold personal information.
CREATE TABLE IF NOT EXISTS system_errors (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    fingerprint TEXT    NOT NULL UNIQUE,
    method      TEXT    NOT NULL,
    route       TEXT    NOT NULL,
    kind        TEXT    NOT NULL,
    place       TEXT    NOT NULL,
    hits        INTEGER NOT NULL DEFAULT 1,
    status      TEXT    NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
    note        TEXT,
    resolved_by INTEGER REFERENCES users(id),
    first_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    last_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS system_error_hits (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    error_id INTEGER NOT NULL REFERENCES system_errors(id),
    at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_system_error_hits_at ON system_error_hits(at);
CREATE TABLE IF NOT EXISTS system_alert_rules (
    metric         TEXT    PRIMARY KEY CHECK (metric IN ('server_errors', 'login_failed', 'sync_failed')),
    threshold      INTEGER NOT NULL CHECK (threshold > 0),
    window_minutes INTEGER NOT NULL CHECK (window_minutes BETWEEN 5 AND 1440),
    is_on          INTEGER NOT NULL DEFAULT 1 CHECK (is_on IN (0, 1)),
    last_alert_at  TEXT,
    updated_by     INTEGER REFERENCES users(id)
);
INSERT INTO system_alert_rules (metric, threshold, window_minutes) VALUES ('server_errors', 5, 15), ('login_failed', 50, 60), ('sync_failed', 3, 1440);
CREATE TABLE IF NOT EXISTS fleet_vehicles (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    title          TEXT    NOT NULL,
    plate          TEXT    NOT NULL UNIQUE,
    capacity_kg    INTEGER CHECK (capacity_kg IS NULL OR capacity_kg > 0),
    driver_user_id INTEGER REFERENCES users(id),
    is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS fleet_assignments (
    shipment_id   INTEGER PRIMARY KEY REFERENCES logistics_shipments(id),
    vehicle_id    INTEGER NOT NULL REFERENCES fleet_vehicles(id),
    position      INTEGER NOT NULL DEFAULT 1,
    code_attempts INTEGER NOT NULL DEFAULT 0,
    assigned_by   INTEGER REFERENCES users(id),
    assigned_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_fleet_assignments_vehicle ON fleet_assignments(vehicle_id);
CREATE TABLE IF NOT EXISTS delivery_proofs (
    shipment_id   INTEGER PRIMARY KEY REFERENCES logistics_shipments(id),
    method        TEXT    NOT NULL CHECK (method IN ('code', 'photo', 'signature')),
    receiver_name TEXT    NOT NULL,
    image         TEXT,
    recorded_by   INTEGER NOT NULL REFERENCES users(id),
    recorded_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    CHECK (method = 'code' OR image IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS product_questions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id  INTEGER NOT NULL REFERENCES products(id),
    user_id     INTEGER NOT NULL REFERENCES users(id),
    body        TEXT    NOT NULL,
    status      TEXT    NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'answered', 'rejected')),
    answer      TEXT,
    answered_by INTEGER REFERENCES users(id),
    answered_at TEXT,
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_product_questions_product ON product_questions(product_id, status);
CREATE TABLE IF NOT EXISTS product_certificates (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id  INTEGER NOT NULL REFERENCES products(id),
    title       TEXT    NOT NULL,
    issuer      TEXT    NOT NULL,
    number      TEXT    NOT NULL,
    valid_until TEXT,
    asset_id    TEXT REFERENCES media_assets(id),
    is_shown    INTEGER NOT NULL DEFAULT 1 CHECK (is_shown IN (0, 1)),
    created_by  INTEGER REFERENCES users(id),
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE (product_id, issuer, number)
);
CREATE TABLE IF NOT EXISTS product_spin_frames (
    product_id INTEGER NOT NULL REFERENCES products(id),
    position   INTEGER NOT NULL CHECK (position BETWEEN 1 AND 36),
    asset_id   TEXT    NOT NULL REFERENCES media_assets(id),
    PRIMARY KEY (product_id, position)
);
