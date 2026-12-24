-- 0089: staff group orders with colleagues (سفارش گروهی همکاران، طرح استیچ 85).
-- ADDITIVE ONLY: three new tables. Nothing existing is altered, dropped or rewritten.
-- A group order lives inside ONE organization: only active members of that organization can join (invite code),
-- each member keeps an own share (packs allowed by the organization's open benefit programs), the organiser
-- locks the merged basket, then every member pays HIS OWN share through the normal staff checkout (own staff
-- cart, own welfare wallet / credit allocation). No money is held or moved by these tables.
CREATE TABLE IF NOT EXISTS staff_group_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    organization_id INTEGER NOT NULL REFERENCES organizations(id),
    organizer_user_id INTEGER NOT NULL REFERENCES users(id),
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 3 AND 120),
    note TEXT,
    invite_code TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'locked', 'cancelled')),
    closes_at TEXT,
    locked_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_staff_group_orders_org ON staff_group_orders(organization_id, status);

CREATE TABLE IF NOT EXISTS staff_group_order_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_order_id INTEGER NOT NULL REFERENCES staff_group_orders(id),
    user_id INTEGER NOT NULL REFERENCES users(id),
    membership_id INTEGER NOT NULL REFERENCES organization_memberships(id),
    is_organizer INTEGER NOT NULL DEFAULT 0 CHECK (is_organizer IN (0, 1)),
    share_status TEXT NOT NULL DEFAULT 'open' CHECK (share_status IN ('open', 'moved_to_cart')),
    moved_at TEXT,
    joined_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (group_order_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_staff_group_members_user ON staff_group_order_members(user_id);

-- One row per (member, pack). Removing a pack sets quantity = 0 (rows are never deleted).
CREATE TABLE IF NOT EXISTS staff_group_order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    group_order_id INTEGER NOT NULL REFERENCES staff_group_orders(id),
    member_id INTEGER NOT NULL REFERENCES staff_group_order_members(id),
    pack_id INTEGER NOT NULL REFERENCES packs(id),
    quantity INTEGER NOT NULL CHECK (quantity BETWEEN 0 AND 50),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (member_id, pack_id)
);
