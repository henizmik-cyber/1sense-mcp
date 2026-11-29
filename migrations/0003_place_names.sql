-- Name lookups for the Germany-wide parcel index (main DB; small tables).
--
-- municipalities: every distinct parcels.municipality per Land, with search
-- keys. Official names carry suffixes ("Hannover, Landeshauptstadt",
-- "Halle (Saale), Stadt"), so search_parcels resolves a typed city to the
-- exact stored names here, then queries the shard by exact name (indexed).
CREATE TABLE IF NOT EXISTS municipalities (
  land TEXT NOT NULL,
  name TEXT NOT NULL,              -- exactly as stored in parcels.municipality
  search_key TEXT NOT NULL,        -- lowercased, suffix-stripped variant
  PRIMARY KEY (land, name, search_key)
);
CREATE INDEX IF NOT EXISTS idx_municipalities_key ON municipalities (search_key);

-- gemarkungen: Gemarkung number -> name for Länder whose parcel data carries
-- only the number (INSPIRE / raw NAS sources). Read-time lookup, so the
-- parcel rows themselves are not rewritten.
CREATE TABLE IF NOT EXISTS gemarkungen (
  land TEXT NOT NULL,
  gemarkung_nr TEXT NOT NULL,
  name TEXT NOT NULL,
  PRIMARY KEY (land, gemarkung_nr)
);
