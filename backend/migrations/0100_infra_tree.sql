CREATE TABLE category_alerts (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 category_id INTEGER NOT NULL REFERENCES categories(id),
 phone TEXT NOT NULL,
 UNIQUE(category_id,phone)
);
CREATE INDEX infra_parent ON categories(parent_id,sort_order,id);
