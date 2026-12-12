-- Record the exact previous text before updating any label. The runner wraps
-- the entire migration in one transaction. Never match on a prefix alone.
CREATE TABLE IF NOT EXISTS pack_display_text_history (
    migration_version TEXT NOT NULL,
    source_field TEXT NOT NULL,
    row_id BIGINT NOT NULL,
    source_key TEXT NOT NULL,
    old_text TEXT NOT NULL,
    new_text TEXT NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (migration_version, source_field, row_id)
);

WITH titles(slug, old_title) AS (
    VALUES
        ('nowruz', 'پک نوروز'),
        ('yalda', 'پک شب یلدا'),
        ('org-hospitality', 'پک پذیرایی سازمانی'),
        ('office-desk', 'پک تجهیزات میز کار'),
        ('family-protein', 'پک پروتئین خانواده'),
        ('breakfast', 'پک صبحانه'),
        ('catering-bulk', 'پک عمده آشپزخانه و کترینگ'),
        ('custom-org', 'پک سفارشی سازمانی'),
        ('family-daily', 'پک روزمره خانواده'),
        ('economy-small', 'پک اقتصادی کوچک'),
        ('premium-family', 'پک ممتاز خانواده'),
        ('gathering-tea', 'پک دورهمی و دمنوش'),
        ('party', 'پک جشن و مهمانی'),
        ('nuts-health', 'پک آجیل سلامت'),
        ('bbq', 'پک کباب و مهمانی'),
        ('seafood', 'پک غذای دریایی'),
        ('new-home', 'پک لوازم خانه نو'),
        ('study-remote', 'پک دانشجویی و دورکاری'),
        ('small-office', 'پک تجهیز دفتر کوچک')
), category_labels(slug, old_name, new_name) AS (
    VALUES
        ('gift-seasonal', 'هدیه و پک‌های مناسبتی', 'هدیه و سبدهای آمادهٔ مناسبتی'),
        ('gift-seasonal--packs', 'پک‌های مناسبتی', 'سبدهای آمادهٔ مناسبتی'),
        ('gift-seasonal--packs--yalda', 'پک یلدا', 'سبد آماده یلدا'),
        ('gift-seasonal--packs--nowruz', 'پک نوروز', 'سبد آماده نوروز'),
        ('gift-seasonal--packs--ramadan', 'پک رمضان', 'سبد آماده رمضان'),
        ('gift-seasonal--packs--corporate', 'پک هدیه سازمانی', 'سبد آماده هدیه سازمانی')
), changes(source_field, row_id, source_key, old_text, new_text) AS (
    SELECT 'packs.title_fa', p.id, p.slug, p.title_fa, 'سبد آماده ' || substr(p.title_fa, 4)
    FROM packs p JOIN titles t ON t.slug = p.slug AND t.old_title = p.title_fa
    UNION ALL
    SELECT 'packs.purpose_fa', id, slug, purpose_fa, 'نقطه شروع برای ساخت سبد آماده اختصاصی سازمان؛ همه اقلام قابل تغییر است'
    FROM packs WHERE slug = 'custom-org' AND purpose_fa = 'نقطه شروع برای ساخت پک اختصاصی سازمان؛ همه اقلام قابل تغییر است'
    UNION ALL
    SELECT 'categories.name_fa', c.id, c.slug, c.name_fa, l.new_name
    FROM categories c JOIN category_labels l ON l.slug = c.slug AND l.old_name = c.name_fa
    WHERE c.seed_source = 'phase6'
    UNION ALL
    SELECT 'attribute_definitions.name_fa', id, code, name_fa, replace(name_fa, 'پک', 'سبد آماده')
    FROM attribute_definitions
    WHERE (code = 'item_count' AND name_fa = 'تعداد اقلام پک')
       OR (code = 'contents' AND name_fa = 'اقلام داخل پک')
    UNION ALL
    SELECT 'category_variation_themes.name_fa', t.id, t.code, t.name_fa, 'اندازه سبد آماده'
    FROM category_variation_themes t JOIN categories c ON c.id = t.category_id
    WHERE c.slug = 'gift-seasonal' AND t.code = 'size' AND t.name_fa = 'اندازه پک'
)
INSERT INTO pack_display_text_history (migration_version, source_field, row_id, source_key, old_text, new_text)
SELECT '0096', source_field, row_id, source_key, old_text, new_text FROM changes WHERE TRUE
ON CONFLICT (migration_version, source_field, row_id) DO NOTHING;

UPDATE packs AS target SET title_fa = h.new_text
FROM pack_display_text_history AS h
WHERE h.migration_version = '0096' AND h.source_field = 'packs.title_fa'
  AND target.id = h.row_id AND target.slug = h.source_key AND target.title_fa = h.old_text;

UPDATE packs AS target SET purpose_fa = h.new_text
FROM pack_display_text_history AS h
WHERE h.migration_version = '0096' AND h.source_field = 'packs.purpose_fa'
  AND target.id = h.row_id AND target.slug = h.source_key AND target.purpose_fa = h.old_text;

UPDATE categories AS target SET name_fa = h.new_text
FROM pack_display_text_history AS h
WHERE h.migration_version = '0096' AND h.source_field = 'categories.name_fa'
  AND target.id = h.row_id AND target.slug = h.source_key AND target.name_fa = h.old_text;

UPDATE attribute_definitions AS target SET name_fa = h.new_text
FROM pack_display_text_history AS h
WHERE h.migration_version = '0096' AND h.source_field = 'attribute_definitions.name_fa'
  AND target.id = h.row_id AND target.code = h.source_key AND target.name_fa = h.old_text;

UPDATE category_variation_themes AS target SET name_fa = h.new_text
FROM pack_display_text_history AS h
WHERE h.migration_version = '0096' AND h.source_field = 'category_variation_themes.name_fa'
  AND target.id = h.row_id AND target.code = h.source_key AND target.name_fa = h.old_text;
