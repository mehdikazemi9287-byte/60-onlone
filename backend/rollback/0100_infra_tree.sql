-- Offline only. Archive, never drop. Reverse archive names before reactivation.
ALTER TABLE category_alerts RENAME TO archived_category_alerts;
-- Retain non-destructive index infra_parent.
