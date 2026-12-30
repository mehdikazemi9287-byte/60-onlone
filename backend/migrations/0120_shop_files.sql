-- Booth catalogue (PDF) and gallery photos (spec 2026-12-25, section 5). Additive only. Public only after an admin approves;
-- files live in DOCUMENT_STORAGE_DIR by their sha256. A withdrawn row stays.
CREATE TABLE IF NOT EXISTS shop_files (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    supplier_id  INTEGER NOT NULL REFERENCES suppliers(id),
    kind         TEXT    NOT NULL CHECK (kind IN ('catalog', 'gallery')),
    title        TEXT    NOT NULL,
    content_type TEXT    NOT NULL CHECK (content_type IN ('application/pdf', 'image/webp')),
    sha256       TEXT    NOT NULL,
    size_bytes   INTEGER NOT NULL,
    status       TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'withdrawn')),
    note         TEXT,
    uploaded_by  INTEGER NOT NULL REFERENCES users(id),
    decided_by   INTEGER REFERENCES users(id),
    decided_at   TEXT,
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_shop_files_supplier ON shop_files(supplier_id, status);
