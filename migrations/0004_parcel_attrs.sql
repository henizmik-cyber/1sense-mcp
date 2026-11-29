-- Filter attributes per parcel (scripts/ingest/derive_attributes.py).
-- Derived from data already loaded, never invented:
--   use_class            asset class of the Bodenrichtwert zone the parcel
--                        lies in (BRW-zone use, not ALKIS actual use)
--   brw_eur_m2/brw_stand that zone's value and Stichtag
--   est_land_value_eur   area_m2 × brw_eur_m2 (estimate)
--   bldg_*               LoD2 buildings inside the parcel; NULL = no LoD2
--                        data for the Land (unknown), 0 = none found
-- No new indexes: sorting/filtering runs inside the city or bbox scope the
-- search already requires (reads are cheap, index writes are not).
ALTER TABLE parcels ADD COLUMN use_class TEXT;
ALTER TABLE parcels ADD COLUMN brw_eur_m2 REAL;
ALTER TABLE parcels ADD COLUMN brw_stand TEXT;
ALTER TABLE parcels ADD COLUMN est_land_value_eur REAL;
ALTER TABLE parcels ADD COLUMN bldg_count INTEGER;
ALTER TABLE parcels ADD COLUMN bldg_footprint_m2 REAL;
ALTER TABLE parcels ADD COLUMN bldg_floor_area_m2 REAL;
ALTER TABLE parcels ADD COLUMN bldg_height_m REAL;
