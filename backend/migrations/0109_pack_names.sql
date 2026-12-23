-- Owner naming rule (2026-12-13, approved for the live names 2026-12-23): before checkout it is always «پک».
-- Same method as 0096: the exact previous text is recorded first, and only exact known texts change (manual edits stay).
WITH titles(slug, old_title) AS (
    VALUES
        ('nowruz', 'سبد آماده نوروز'),
        ('yalda', 'سبد آماده شب یلدا'),
        ('org-hospitality', 'سبد آماده پذیرایی سازمانی'),
        ('office-desk', 'سبد آماده تجهیزات میز کار'),
        ('family-protein', 'سبد آماده پروتئین خانواده'),
        ('breakfast', 'سبد آماده صبحانه'),
        ('catering-bulk', 'سبد آماده عمده آشپزخانه و کترینگ'),
        ('custom-org', 'سبد آماده سفارشی سازمانی'),
        ('family-daily', 'سبد آماده روزمره خانواده'),
        ('economy-small', 'سبد آماده اقتصادی کوچک'),
        ('premium-family', 'سبد آماده ممتاز خانواده'),
        ('gathering-tea', 'سبد آماده دورهمی و دمنوش'),
        ('party', 'سبد آماده جشن و مهمانی'),
        ('nuts-health', 'سبد آماده آجیل سلامت'),
        ('bbq', 'سبد آماده کباب و مهمانی'),
        ('seafood', 'سبد آماده غذای دریایی'),
        ('new-home', 'سبد آماده لوازم خانه نو'),
        ('study-remote', 'سبد آماده دانشجویی و دورکاری'),
        ('small-office', 'سبد آماده تجهیز دفتر کوچک')
), changes(source_field, row_id, source_key, old_text, new_text) AS (
    SELECT 'packs.title_fa', p.id, p.slug, p.title_fa, replace(p.title_fa, 'سبد آماده ', 'پک ')
    FROM packs p JOIN titles t ON t.slug = p.slug AND t.old_title = p.title_fa
    UNION ALL
    SELECT 'packs.purpose_fa', id, slug, purpose_fa, replace(purpose_fa, 'سبد آماده ', 'پک ')
    FROM packs WHERE slug = 'custom-org' AND purpose_fa = 'نقطه شروع برای ساخت سبد آماده اختصاصی سازمان؛ همه اقلام قابل تغییر است'
)
INSERT INTO pack_display_text_history (migration_version, source_field, row_id, source_key, old_text, new_text)
SELECT '0109', source_field, row_id, source_key, old_text, new_text FROM changes WHERE TRUE
ON CONFLICT (migration_version, source_field, row_id) DO NOTHING;

UPDATE packs AS target SET title_fa = h.new_text
FROM pack_display_text_history AS h
WHERE h.migration_version = '0109' AND h.source_field = 'packs.title_fa'
  AND target.id = h.row_id AND target.slug = h.source_key AND target.title_fa = h.old_text;

UPDATE packs AS target SET purpose_fa = h.new_text
FROM pack_display_text_history AS h
WHERE h.migration_version = '0109' AND h.source_field = 'packs.purpose_fa'
  AND target.id = h.row_id AND target.slug = h.source_key AND target.purpose_fa = h.old_text;
