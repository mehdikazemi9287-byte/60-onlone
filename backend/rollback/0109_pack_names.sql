-- Offline only. Puts the previous pack names back from the recorded history; history rows are kept.
UPDATE packs AS target SET title_fa = h.old_text
FROM pack_display_text_history AS h
WHERE h.migration_version = '0109' AND h.source_field = 'packs.title_fa'
  AND target.id = h.row_id AND target.title_fa = h.new_text;
UPDATE packs AS target SET purpose_fa = h.old_text
FROM pack_display_text_history AS h
WHERE h.migration_version = '0109' AND h.source_field = 'packs.purpose_fa'
  AND target.id = h.row_id AND target.purpose_fa = h.new_text;
