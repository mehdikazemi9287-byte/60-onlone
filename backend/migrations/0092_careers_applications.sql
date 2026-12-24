-- 0092: «همکاری با ما / استخدام» — job applications and business-partnership requests from the public /careers page.
-- ADDITIVE ONLY: one new table and its indexes. Nothing existing is altered, dropped or rewritten.
-- v1 stores what the applicant typed; there is no file upload (a résumé/portfolio is an optional http(s) LINK).
-- Nothing is e-mailed or sent by SMS automatically. Rate limited per mobile and per IP in careers_service.
CREATE TABLE IF NOT EXISTS careers_applications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL CHECK (kind IN ('job', 'partner')),
    category TEXT NOT NULL CHECK (
        (kind = 'job' AND category IN ('marketer', 'sales', 'support', 'finance', 'warehouse', 'content', 'tech', 'other'))
        OR (kind = 'partner' AND category IN ('supplier', 'brand', 'retail', 'logistics', 'bulk_buyer', 'other'))
    ),
    full_name TEXT NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 120),
    mobile TEXT NOT NULL,
    email TEXT,
    province TEXT,
    city TEXT,
    company_name TEXT,
    message TEXT,
    link_url TEXT,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'contacted', 'rejected', 'accepted')),
    admin_note TEXT,
    reviewed_by_user_id INTEGER REFERENCES users(id),
    ip_address TEXT,
    consented_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_careers_applications_queue ON careers_applications(kind, status, created_at);
CREATE INDEX IF NOT EXISTS idx_careers_applications_mobile ON careers_applications(mobile, created_at);
CREATE INDEX IF NOT EXISTS idx_careers_applications_ip ON careers_applications(ip_address, created_at);
