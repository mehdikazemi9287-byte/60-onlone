-- Offline only. Archive, never drop. Reverse archive names before reactivation.
ALTER TABLE buying_orders RENAME TO archived_buying_orders;
ALTER TABLE buying_grants RENAME TO archived_buying_grants;
ALTER TABLE buying_access RENAME TO archived_buying_access;
ALTER TABLE buying_prices RENAME TO archived_buying_prices;
ALTER TABLE buying_levels RENAME TO archived_buying_levels;
