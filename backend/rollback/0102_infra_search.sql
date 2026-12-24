-- Offline only. Archive, never drop. Reverse archive names before reactivation.
ALTER TABLE public_listing_details RENAME TO archived_public_listing_details;
-- Retain non-destructive index infra_sales.
-- Retain non-destructive index infra_listing.
