-- «فرصت نمایندگی» (spec 2026-12-25, section 9-3): what the owner offers per province, and who applied. Additive only.
-- An empty commission means «در قرارداد مشخص می‌شود»; no rate is ever seeded.
CREATE TABLE IF NOT EXISTS agency_opportunities (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    kind             TEXT    NOT NULL CHECK (kind IN ('pickup_store', 'sales_agent', 'distributor')),
    title            TEXT    NOT NULL,
    goods            TEXT,
    province_id      INTEGER NOT NULL REFERENCES network_provinces(id),
    cities           TEXT,
    exclusive        INTEGER NOT NULL DEFAULT 0 CHECK (exclusive IN (0, 1)),
    needs_json       TEXT    NOT NULL DEFAULT '{}',
    offers_json      TEXT    NOT NULL DEFAULT '[]',
    commission       TEXT,
    status           TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'closed')),
    created_by       INTEGER NOT NULL REFERENCES users(id),
    created_at       TEXT    NOT NULL,
    updated_at       TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_agency_opportunities_open ON agency_opportunities(status, province_id);

-- status 'waiting' = no open opportunity in the province yet; the person asked to be told (opportunity_id is NULL).
CREATE TABLE IF NOT EXISTS agency_applications (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    opportunity_id   INTEGER REFERENCES agency_opportunities(id),
    user_id          INTEGER NOT NULL REFERENCES users(id),
    full_name        TEXT,
    mobile           TEXT,
    company_name     TEXT,
    province_id      INTEGER NOT NULL REFERENCES network_provinces(id),
    city             TEXT,
    experience       TEXT,
    message          TEXT,
    status           TEXT    NOT NULL DEFAULT 'submitted'
                             CHECK (status IN ('waiting', 'submitted', 'reviewing', 'talking', 'contract', 'active', 'rejected')),
    note             TEXT,
    branch_id        INTEGER REFERENCES chain_branches(id),
    handled_by       INTEGER REFERENCES users(id),
    ip_address       TEXT,
    consented_at     TEXT,
    created_at       TEXT    NOT NULL,
    updated_at       TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_agency_applications_user ON agency_applications(user_id, id);
CREATE INDEX IF NOT EXISTS ix_agency_applications_queue ON agency_applications(status, id);
