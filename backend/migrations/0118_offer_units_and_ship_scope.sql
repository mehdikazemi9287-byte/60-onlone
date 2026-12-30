-- B2B card (spec 2026-12-25, section 4): how a supplier sells and where it ships. Additive only; every column is optional.
-- Price and quantity stay per base unit of the good; units_per_pack is shown and used only to check multiples.
ALTER TABLE seller_offers ADD COLUMN sale_unit TEXT CHECK (sale_unit IS NULL OR sale_unit IN ('piece', 'pack', 'carton', 'kg'));
ALTER TABLE seller_offers ADD COLUMN units_per_pack INTEGER CHECK (units_per_pack IS NULL OR units_per_pack >= 1);
ALTER TABLE seller_offers ADD COLUMN ship_scope TEXT CHECK (ship_scope IS NULL OR ship_scope IN ('country', 'provinces'));
CREATE TABLE IF NOT EXISTS seller_offer_provinces (
    offer_id    INTEGER NOT NULL REFERENCES seller_offers(id),
    province_id INTEGER NOT NULL REFERENCES network_provinces(id),
    PRIMARY KEY (offer_id, province_id)
);
CREATE INDEX IF NOT EXISTS ix_seller_offer_provinces_province ON seller_offer_provinces(province_id);
