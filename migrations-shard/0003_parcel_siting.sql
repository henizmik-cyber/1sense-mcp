-- Siting attributes for parcels >= 0.5 ha (scripts/ingest/dc_parcels.py).
--
-- parcel_grid is derived from OpenStreetMap (© OpenStreetMap contributors,
-- ODbL 1.0) and is kept as its own table so ODbL share-alike applies to it
-- alone; it must be offered under ODbL to anyone who asks.
CREATE TABLE IF NOT EXISTS parcel_grid (
  id TEXT PRIMARY KEY,        -- parcels.id
  d110_m INTEGER,             -- parcel edge -> nearest substation >= 110 kV
  d220_m INTEGER,
  d380_m INTEGER,
  sub_kv INTEGER,             -- that nearest >= 110 kV substation
  sub_osm TEXT                -- its OSM id (node/…, way/…)
);
-- parcel_site: BfN protected areas (GeoNutzV), BfG Wasserschutz- and
-- Überschwemmungsgebiete (CC BY 4.0), MaStR generation (dl-de/by-2.0).
-- *_pct = share of the parcel's area inside that kind of area.
CREATE TABLE IF NOT EXISTS parcel_site (
  id TEXT PRIMARY KEY,
  prot_pct INTEGER,           -- NSG, Nationalpark, Naturmonument, BR core/buffer
  n2k_pct INTEGER,            -- Natura 2000 (FFH, Vogelschutz)
  lsg_pct INTEGER,            -- Landschaftsschutzgebiet
  wsg_pct INTEGER,            -- Trinkwasserschutzgebiet
  flood_pct INTEGER,          -- festgesetztes Überschwemmungsgebiet
  gen_wind_mw REAL,           -- MaStR units >= 1 MW in operation within 10 km
  gen_solar_mw REAL,
  gen_other_mw REAL
);
