-- 0095: personal money wallet «کیف پول ۶۰آنلاین» (owner decision D-2026-12-08-2).
-- ADDITIVE ONLY: new tables, new nullable/defaulted columns and two new ledger accounts. Nothing is dropped,
-- rewritten or deleted.
--
-- The personal wallet is the customer's OWN money. It is never mixed with organization credit
-- (credit_allocations / credit_ledger_entries) or the employer-funded welfare wallet (welfare_*).
--
-- Money model (double-entry, see app/services/ledger_service.py):
--   2070 «کیف پول مشتریان»  liability — what 60Online owes customers as wallet balance.
--   2071 «برداشت از کیف پول در انتظار پرداخت» liability — balance a customer asked to be paid to their bank
--         account (Sheba), held until finance pays it.
-- The per-customer balance is derived from wallet_entries (append-only); it is never stored as a mutable column.

INSERT OR IGNORE INTO ledger_accounts (code, name_fa, type) VALUES
    ('2070', 'کیف پول مشتریان (موجودی شخصی)', 'liability');
INSERT OR IGNORE INTO ledger_accounts (code, name_fa, type) VALUES
    ('2071', 'برداشت از کیف پول در انتظار پرداخت', 'liability');

-- Every movement of a customer's wallet. direction 'credit' raises the balance, 'debit' lowers it.
-- idempotency_key is UNIQUE: replaying any write can never move money twice.
CREATE TABLE IF NOT EXISTS wallet_entries (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id            INTEGER NOT NULL REFERENCES users(id),
    entry_type         TEXT    NOT NULL CHECK (entry_type IN (
                           'topup', 'order_payment', 'order_payment_reversal', 'refund_cancellation',
                           'refund_finance', 'refund_return', 'withdrawal_hold', 'withdrawal_reversal')),
    direction          TEXT    NOT NULL CHECK (direction IN ('credit', 'debit')),
    amount_minor       INTEGER NOT NULL CHECK (amount_minor > 0),
    currency           TEXT    NOT NULL DEFAULT 'IRR',
    idempotency_key    TEXT    NOT NULL UNIQUE,
    topup_id           INTEGER,
    payment_intent_id  INTEGER,
    order_id           INTEGER,
    withdrawal_id      INTEGER,
    ledger_reference   TEXT,
    note               TEXT,
    created_by_user_id INTEGER,
    created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS ix_wallet_entries_user ON wallet_entries(user_id, id);
CREATE INDEX IF NOT EXISTS ix_wallet_entries_intent ON wallet_entries(payment_intent_id);

CREATE TRIGGER IF NOT EXISTS wallet_entries_no_update
BEFORE UPDATE ON wallet_entries
BEGIN
    SELECT RAISE(ABORT, 'wallet_entries is append-only: UPDATE is forbidden');
END;

CREATE TRIGGER IF NOT EXISTS wallet_entries_no_delete
BEFORE DELETE ON wallet_entries
BEGIN
    SELECT RAISE(ABORT, 'wallet_entries is append-only: DELETE is forbidden');
END;

-- A top-up attempt through the card gateway. It credits the wallet ONLY after the gateway verified the payment
-- (status 'paid'); a forged or failed callback leaves it 'failed' and the wallet untouched.
CREATE TABLE IF NOT EXISTS wallet_topups (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    reference        TEXT    NOT NULL UNIQUE,
    user_id          INTEGER NOT NULL REFERENCES users(id),
    amount_minor     INTEGER NOT NULL CHECK (amount_minor > 0),
    currency         TEXT    NOT NULL DEFAULT 'IRR',
    status           TEXT    NOT NULL DEFAULT 'pending'
                         CHECK (status IN ('pending', 'redirected', 'paid', 'failed', 'expired')),
    provider         TEXT,
    provider_ref     TEXT,
    gateway_receipt  TEXT,
    redirect_json    TEXT,
    failure_reason   TEXT,
    idempotency_key  TEXT    NOT NULL,
    request_hash     TEXT    NOT NULL,
    created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    paid_at          TEXT,
    UNIQUE (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS ix_wallet_topups_user ON wallet_topups(user_id, id);
CREATE INDEX IF NOT EXISTS ix_wallet_topups_status ON wallet_topups(status, id);
CREATE UNIQUE INDEX IF NOT EXISTS ux_wallet_topups_receipt ON wallet_topups(provider, gateway_receipt)
    WHERE gateway_receipt IS NOT NULL;

-- The customer's own bank card / Sheba for refunds to a bank account.
-- A full card number is NEVER stored: only the last 4 digits the customer typed, the bank name and holder name.
-- The Sheba (IBAN, IR + 24 digits, mod-97 checked) is stored because finance needs it to wire a refund;
-- every customer-facing read masks it to the last 4 digits. Nothing is verified with a bank (status shown as such).
-- Rows are never deleted: «حذف» archives the row (status = 'archived').
CREATE TABLE IF NOT EXISTS user_bank_accounts (
    id                 INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id            INTEGER NOT NULL REFERENCES users(id),
    bank_name          TEXT    NOT NULL,
    holder_name        TEXT    NOT NULL,
    card_last4         TEXT    CHECK (card_last4 IS NULL OR length(card_last4) = 4),
    sheba              TEXT    CHECK (sheba IS NULL OR length(sheba) = 26),
    is_default_refund  INTEGER NOT NULL DEFAULT 0 CHECK (is_default_refund IN (0, 1)),
    status             TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
    created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    CHECK (card_last4 IS NOT NULL OR sheba IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ix_user_bank_accounts_user ON user_bank_accounts(user_id, status);

-- A customer's request to have wallet balance paid to their Sheba. The amount is held from the wallet when the
-- request is made (so it cannot be spent twice). Staff pay it outside the system and record the bank reference,
-- or reject it (the hold goes back to the wallet). No automatic bank transfer exists.
CREATE TABLE IF NOT EXISTS wallet_withdrawal_requests (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    reference         TEXT    NOT NULL UNIQUE,
    user_id           INTEGER NOT NULL REFERENCES users(id),
    bank_account_id   INTEGER NOT NULL REFERENCES user_bank_accounts(id),
    amount_minor      INTEGER NOT NULL CHECK (amount_minor > 0),
    currency          TEXT    NOT NULL DEFAULT 'IRR',
    status            TEXT    NOT NULL DEFAULT 'pending_finance'
                          CHECK (status IN ('pending_finance', 'paid', 'rejected')),
    bank_reference    TEXT,
    staff_note        TEXT,
    decided_by_user_id INTEGER REFERENCES users(id),
    decided_at        TEXT,
    idempotency_key   TEXT    NOT NULL,
    version           INTEGER NOT NULL DEFAULT 1,
    created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS ix_wallet_withdrawals_status ON wallet_withdrawal_requests(status, id);
CREATE INDEX IF NOT EXISTS ix_wallet_withdrawals_user ON wallet_withdrawal_requests(user_id, id);

-- How much of a checkout / order the personal wallet paid. 0 for every existing row (default), so nothing changes
-- for orders placed before this migration. card share = cash_minor - welfare_minor - wallet_minor.
ALTER TABLE payment_intents ADD COLUMN wallet_minor INTEGER NOT NULL DEFAULT 0 CHECK (wallet_minor >= 0);
ALTER TABLE orders ADD COLUMN wallet_minor INTEGER NOT NULL DEFAULT 0 CHECK (wallet_minor >= 0);
ALTER TABLE order_cancellations ADD COLUMN wallet_restored_minor INTEGER NOT NULL DEFAULT 0
    CHECK (wallet_restored_minor >= 0);
ALTER TABLE order_return_requests ADD COLUMN wallet_refund_minor INTEGER NOT NULL DEFAULT 0
    CHECK (wallet_refund_minor >= 0);
