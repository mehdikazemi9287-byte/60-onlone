CREATE TABLE buying_levels (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE
);
CREATE TABLE buying_prices (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 level_id INTEGER NOT NULL REFERENCES buying_levels(id),
 product_id INTEGER NOT NULL REFERENCES products(id),
 amount_minor BIGINT NOT NULL CHECK(amount_minor>0),
 UNIQUE(level_id,product_id)
);
CREATE TABLE buying_access (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 organization_id INTEGER NOT NULL REFERENCES organizations(id),
 level_id INTEGER NOT NULL REFERENCES buying_levels(id),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 UNIQUE(organization_id,level_id)
);
CREATE TABLE buying_grants (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 membership_id INTEGER NOT NULL REFERENCES organization_memberships(id),
 level_id INTEGER NOT NULL REFERENCES buying_levels(id),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 UNIQUE(membership_id,level_id)
);
CREATE TABLE buying_orders (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 organization_id INTEGER NOT NULL REFERENCES organizations(id), organization_name TEXT NOT NULL,
 user_id INTEGER NOT NULL REFERENCES users(id),
 level_id INTEGER NOT NULL REFERENCES buying_levels(id), level_name TEXT NOT NULL,
 product_id INTEGER NOT NULL REFERENCES products(id),
 amount_minor BIGINT NOT NULL CHECK(amount_minor>0),
 quantity INTEGER NOT NULL CHECK(quantity>0), created_at TEXT NOT NULL,
 request_key TEXT NOT NULL, UNIQUE(user_id,request_key)
);
