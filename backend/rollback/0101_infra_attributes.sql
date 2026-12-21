-- Offline only. Archive, never drop. Reverse archive names before reactivation.
ALTER TABLE attribute_tiles RENAME TO archived_attribute_tiles;
