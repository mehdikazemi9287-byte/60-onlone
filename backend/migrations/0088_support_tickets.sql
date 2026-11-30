-- 0088: support tickets and conversation (Stitch 87 — تیکت پشتیبانی و گفتگو).
-- ADDITIVE ONLY: two new tables, their indexes and append-only triggers on the messages. Nothing is dropped or rewritten.
-- A ticket belongs to one user; an optional linked order must be that user's own order (checked in the service).
-- Messages are text only (no attachment column: there is no safe general-purpose upload mechanism for this yet).

CREATE TABLE support_tickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id),
    order_id INTEGER REFERENCES orders(id),
    category TEXT NOT NULL CHECK (category IN ('order', 'delivery', 'payment', 'return', 'invoice', 'account', 'product', 'organization', 'other')),
    subject TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'waiting_customer', 'waiting_support', 'closed')),
    priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high', 'urgent')),
    assigned_user_id INTEGER REFERENCES users(id),
    idempotency_key TEXT NOT NULL,
    payload_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    last_message_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    closed_at TEXT,
    closed_by_user_id INTEGER REFERENCES users(id),
    UNIQUE (user_id, idempotency_key)
);
CREATE INDEX idx_support_tickets_user ON support_tickets(user_id, last_message_at);
CREATE INDEX idx_support_tickets_queue ON support_tickets(status, priority, last_message_at);
CREATE INDEX idx_support_tickets_assigned ON support_tickets(assigned_user_id, status);

CREATE TABLE support_ticket_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ticket_id INTEGER NOT NULL REFERENCES support_tickets(id),
    author_user_id INTEGER NOT NULL REFERENCES users(id),
    author_role TEXT NOT NULL CHECK (author_role IN ('customer', 'staff')),
    body TEXT NOT NULL,
    idempotency_key TEXT,
    payload_hash TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (ticket_id, author_user_id, idempotency_key)
);
CREATE INDEX idx_support_ticket_messages_ticket ON support_ticket_messages(ticket_id, id);
CREATE INDEX idx_support_ticket_messages_author ON support_ticket_messages(author_user_id, created_at);
CREATE TRIGGER support_ticket_messages_no_update BEFORE UPDATE ON support_ticket_messages BEGIN SELECT RAISE(ABORT, 'support messages are append only'); END;
CREATE TRIGGER support_ticket_messages_no_delete BEFORE DELETE ON support_ticket_messages BEGIN SELECT RAISE(ABORT, 'support messages are append only'); END;
