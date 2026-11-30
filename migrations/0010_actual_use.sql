-- Actual use (ALKIS tatsächliche Nutzung) and sites per parcel
-- (scripts/ingest/derive_actual_use*.py, derive_sites.py, make_actual_use_sql.py).
--   actual_use       dominant use by area (taxonomy in src/lib/actual-use.ts)
--   actual_use_pct   its share of the parcel, %
--   actual_use2      second use covering >= 20 %
--   parking_m2       area used as car park
--   site_*           touching parcels with the same use family; adjacency is
--                    not ownership (different owners are the rule)
-- The cadastre's recorded use, not zoning. No new indexes: filters run inside
-- the city / bbox / radius scope a search already requires (index writes cost).
-- Columns stay NULL until the paced UPDATE batches are loaded.
ALTER TABLE parcels ADD COLUMN actual_use TEXT;
ALTER TABLE parcels ADD COLUMN actual_use_pct INTEGER;
ALTER TABLE parcels ADD COLUMN actual_use2 TEXT;
ALTER TABLE parcels ADD COLUMN parking_m2 REAL;
ALTER TABLE parcels ADD COLUMN site_id TEXT;
ALTER TABLE parcels ADD COLUMN site_parcels INTEGER;
ALTER TABLE parcels ADD COLUMN site_area_m2 REAL;
