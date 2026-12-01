-- 0090: seasonal pack catalogs (کاتالوگ‌های فصلی پک، طرح‌های استیچ 57/58/59) and catalog requests (leads).
-- ADDITIVE ONLY: two new tables. Nothing existing is altered, dropped or rewritten.
-- A catalog is an ordered list of EXISTING packs (pack_ids_json); the public API shows only packs that are
-- published and visible at read time, so a catalog can never show an unpublished pack. The cover is one of
-- those real packs (its first real item image) or none.
CREATE TABLE IF NOT EXISTS pack_catalogs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title_fa TEXT NOT NULL CHECK (length(trim(title_fa)) BETWEEN 3 AND 160),
    season TEXT NOT NULL CHECK (season IN ('yalda', 'nowruz', 'ramadan', 'mehr', 'summer', 'winter', 'other')),
    year_label TEXT,
    description_fa TEXT,
    pack_ids_json TEXT NOT NULL DEFAULT '[]',
    cover_pack_id INTEGER REFERENCES packs(id),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_by_user_id INTEGER REFERENCES users(id),
    published_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_pack_catalogs_status ON pack_catalogs(status, sort_order);

-- «ارسال/درخواست کاتالوگ»: an organization asks for a catalog / quote. Stored for the admin; nothing is sent
-- automatically (no e-mail/WhatsApp integration exists). Rate limited per phone and per IP in the service.
CREATE TABLE IF NOT EXISTS pack_catalog_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    catalog_id INTEGER REFERENCES pack_catalogs(id),
    organization_name TEXT NOT NULL,
    contact_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    occasion TEXT NOT NULL,
    quantity_estimate INTEGER CHECK (quantity_estimate IS NULL OR quantity_estimate BETWEEN 1 AND 1000000),
    message TEXT,
    user_id INTEGER REFERENCES users(id),
    ip_address TEXT,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
    admin_note TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_pack_catalog_requests_phone ON pack_catalog_requests(phone, created_at);
CREATE INDEX IF NOT EXISTS idx_pack_catalog_requests_ip ON pack_catalog_requests(ip_address, created_at);
