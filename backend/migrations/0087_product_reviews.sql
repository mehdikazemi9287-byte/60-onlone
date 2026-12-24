-- 0087: customer product reviews and ratings (نظر و امتیاز خریداران، Stitch 78).
-- ADDITIVE ONLY: one new table and its indexes. Nothing existing is altered, dropped or rewritten.
-- * Only a verified purchaser of a DELIVERED order line may review (enforced in product_review_service).
-- * One review per user per product (UNIQUE); an edit sends the review back to 'pending'.
-- * Public listing/aggregate read only status = 'approved'. products.rating_x10 is NOT a customer rating
--   and is never derived from or mixed with this table.
CREATE TABLE IF NOT EXISTS product_reviews (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id        INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    user_id           INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    order_item_id     INTEGER NOT NULL REFERENCES order_items(id) ON DELETE RESTRICT,
    rating            INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    title             TEXT    NOT NULL DEFAULT '',
    body              TEXT    NOT NULL,
    status            TEXT    NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
    rejection_reason  TEXT,
    moderated_by      INTEGER REFERENCES users(id) ON DELETE SET NULL,
    moderated_at      TEXT,
    edit_count        INTEGER NOT NULL DEFAULT 0 CHECK (edit_count >= 0),
    created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
    updated_at        TEXT    NOT NULL DEFAULT (datetime('now')),
    UNIQUE (user_id, product_id)
);
CREATE INDEX IF NOT EXISTS idx_product_reviews_public ON product_reviews(product_id, status, id);
CREATE INDEX IF NOT EXISTS idx_product_reviews_status ON product_reviews(status, id);
