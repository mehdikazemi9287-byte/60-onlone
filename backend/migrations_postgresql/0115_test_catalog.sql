-- Owner order 2026-12-23: labelled test goods/prices so the shop can be worked on before the real goods arrive.
-- Names, prices and specs are sample facts read from public listings on that day; no photo was copied.
-- The goods themselves are loaded once by scripts/load_test_catalog.py (app/services/test_catalog.sql).
-- Kept apart from the real catalog: provenance 'test', never orderable, one switch (services/test_catalog.py).
CREATE TABLE test_catalog_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL CHECK (enabled IN (0,1)),
    updated_at TEXT NOT NULL
);
INSERT INTO test_catalog_state (id, enabled, updated_at) VALUES (1, 0, '2026-12-23T17:00:00+00:00');

CREATE TABLE test_catalog (
    master_product_id INTEGER PRIMARY KEY REFERENCES master_products(id),
    kind TEXT NOT NULL CHECK (kind IN ('good','price')),
    price_minor BIGINT NOT NULL CHECK (price_minor > 0),
    specs_json TEXT NOT NULL DEFAULT '{}'
);

