CREATE TABLE public_listing_details (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 product_id INTEGER NOT NULL UNIQUE REFERENCES products(id),
 color TEXT NOT NULL,
 seller_type TEXT NOT NULL,
 fast INTEGER NOT NULL CHECK(fast IN (0,1)),
 list_minor BIGINT NOT NULL CHECK(list_minor>=0)
);
CREATE INDEX infra_sales ON order_items(product_id,order_id);
CREATE INDEX infra_listing ON products(is_active,category_id,brand_fa,created_at);
