-- Stitch 085: quick tags, photos and an anonymous name on a customer review. Stitch 018: preferred refund method and pickup slot.
CREATE TABLE IF NOT EXISTS product_review_extras (
    review_id    INTEGER PRIMARY KEY REFERENCES product_reviews(id),
    tags_json    TEXT    NOT NULL DEFAULT '[]',
    is_anonymous INTEGER NOT NULL DEFAULT 0 CHECK (is_anonymous IN (0, 1))
);
CREATE TABLE IF NOT EXISTS product_review_photos (
    review_id INTEGER NOT NULL REFERENCES product_reviews(id),
    asset_id  TEXT    NOT NULL REFERENCES media_assets(id),
    position  INTEGER NOT NULL,
    PRIMARY KEY (review_id, asset_id)
);
CREATE TABLE IF NOT EXISTS order_return_preferences (
    return_id     INTEGER PRIMARY KEY REFERENCES order_return_requests(id),
    refund_method TEXT CHECK (refund_method IS NULL OR refund_method IN ('original', 'wallet')),
    pickup_date   TEXT,
    pickup_slot   TEXT CHECK (pickup_slot IS NULL OR pickup_slot IN ('morning', 'afternoon', 'evening'))
);
-- Stitch 145: a person may switch off optional notification groups. No row = on.
CREATE TABLE IF NOT EXISTS notification_mutes (
    user_id INTEGER NOT NULL REFERENCES users(id),
    grp     TEXT    NOT NULL CHECK (grp IN ('requests', 'benefits', 'stock')),
    PRIMARY KEY (user_id, grp)
);
