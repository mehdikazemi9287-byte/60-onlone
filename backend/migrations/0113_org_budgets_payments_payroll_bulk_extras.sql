-- Stitch 009 / 010 / 011 / 104: department budgets, payment notices (receipt, Sayyad cheque), settlement schedule,
-- payroll deduction requests; and on a bulk case: delivery addresses, proofs to approve, payment preference.
CREATE TABLE IF NOT EXISTS org_department_budgets (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    organization_id INTEGER NOT NULL REFERENCES organizations(id),
    department      TEXT    NOT NULL,
    starts_on       TEXT    NOT NULL,
    ends_on         TEXT    NOT NULL,
    created_by      INTEGER NOT NULL REFERENCES users(id),
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE (organization_id, department, starts_on, ends_on),
    CHECK (ends_on >= starts_on)
);
CREATE TABLE IF NOT EXISTS org_budget_entries (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    budget_id    INTEGER NOT NULL REFERENCES org_department_budgets(id),
    amount_minor INTEGER NOT NULL CHECK (amount_minor <> 0),
    other_id     INTEGER REFERENCES org_department_budgets(id),
    reason       TEXT    NOT NULL,
    created_by   INTEGER NOT NULL REFERENCES users(id),
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_org_budget_entries ON org_budget_entries(budget_id);
CREATE TABLE IF NOT EXISTS org_payment_notices (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    organization_id INTEGER NOT NULL REFERENCES organizations(id),
    kind            TEXT    NOT NULL CHECK (kind IN ('transfer', 'cheque')),
    amount_minor    INTEGER NOT NULL CHECK (amount_minor > 0),
    reference       TEXT    NOT NULL,
    bank_name       TEXT,
    pay_date        TEXT    NOT NULL,
    note            TEXT,
    receipt_image   TEXT,
    status          TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'held', 'settled', 'rejected')),
    answer          TEXT,
    contract_payment_id INTEGER REFERENCES credit_contract_payments(id),
    created_by      INTEGER NOT NULL REFERENCES users(id),
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    handled_by      INTEGER REFERENCES users(id),
    handled_at      TEXT
);
CREATE INDEX IF NOT EXISTS ix_org_payment_notices ON org_payment_notices(status, organization_id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_org_payment_notices_ref ON org_payment_notices(organization_id, kind, reference) WHERE status <> 'rejected';
CREATE TABLE IF NOT EXISTS org_order_schedule (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id     INTEGER NOT NULL REFERENCES orders(id),
    step         TEXT    NOT NULL CHECK (step IN ('prepay', 'shipped', 'delivered')),
    amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
    paid_reference TEXT,
    paid_at      TEXT,
    updated_by   INTEGER NOT NULL REFERENCES users(id),
    UNIQUE (order_id, step)
);
CREATE TABLE IF NOT EXISTS org_payroll_policies (
    organization_id INTEGER PRIMARY KEY REFERENCES organizations(id),
    enabled         INTEGER NOT NULL DEFAULT 0 CHECK (enabled IN (0, 1)),
    max_minor       INTEGER NOT NULL CHECK (max_minor > 0),
    max_months      INTEGER NOT NULL CHECK (max_months BETWEEN 1 AND 24),
    updated_by      INTEGER NOT NULL REFERENCES users(id),
    updated_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS org_payroll_deductions (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    organization_id INTEGER NOT NULL REFERENCES organizations(id),
    membership_id   INTEGER NOT NULL REFERENCES organization_memberships(id),
    amount_minor    INTEGER NOT NULL CHECK (amount_minor > 0),
    months          INTEGER NOT NULL CHECK (months BETWEEN 1 AND 24),
    note            TEXT,
    status          TEXT    NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'rejected', 'withdrawn')),
    answer          TEXT,
    allocation_reference TEXT,
    decided_by      INTEGER REFERENCES users(id),
    decided_at      TEXT,
    created_at      TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_org_payroll ON org_payroll_deductions(organization_id, status);
CREATE TABLE IF NOT EXISTS bulk_order_destinations (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    bulk_order_id INTEGER NOT NULL REFERENCES bulk_orders(id),
    row_no        INTEGER NOT NULL,
    recipient     TEXT    NOT NULL,
    phone         TEXT    NOT NULL,
    province      TEXT    NOT NULL,
    city          TEXT    NOT NULL,
    address       TEXT    NOT NULL,
    postal_code   TEXT,
    quantity      INTEGER NOT NULL CHECK (quantity > 0),
    UNIQUE (bulk_order_id, row_no)
);
CREATE TABLE IF NOT EXISTS bulk_order_proofs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    bulk_order_id INTEGER NOT NULL REFERENCES bulk_orders(id),
    title         TEXT    NOT NULL,
    note          TEXT,
    image         TEXT    NOT NULL,
    status        TEXT    NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'approved', 'changes')),
    signer_name   TEXT,
    signer_title  TEXT,
    answer        TEXT,
    answered_by   INTEGER REFERENCES users(id),
    answered_at   TEXT,
    answered_ip   TEXT,
    created_by    INTEGER NOT NULL REFERENCES users(id),
    created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_bulk_order_proofs ON bulk_order_proofs(bulk_order_id);
CREATE TABLE IF NOT EXISTS bulk_order_payment_wishes (
    bulk_order_id INTEGER PRIMARY KEY REFERENCES bulk_orders(id),
    method        TEXT    NOT NULL CHECK (method IN ('contract_credit', 'transfer', 'cheque', 'staged')),
    updated_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
