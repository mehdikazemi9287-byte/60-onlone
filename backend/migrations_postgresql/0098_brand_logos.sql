-- PostgreSQL twin of migrations/0098_brand_logos.sql
-- 0098: official brand logos. Brands are plain names (master_products.brand), so logos live in a small
-- side table keyed by the canonical brand name. ADDITIVE ONLY: one new table; nothing existing changes.
-- logo_url is NULL (no logo: storefront keeps its current fallback) or '/api/v1/media/<id>' of an approved
-- public media asset. Rows are never deleted; clearing sets logo_url to NULL and is audited in audit_logs.
CREATE TABLE IF NOT EXISTS brand_logos (
    brand_name TEXT PRIMARY KEY,
    logo_url TEXT,
    updated_by INTEGER NOT NULL REFERENCES users(id),
    updated_at TEXT NOT NULL
);
