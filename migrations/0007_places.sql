-- Search-bar place index (main DB; ~70k rows incl. search-key variants).
-- kind 'gemeinde' (VG250, all of Germany) or 'gemarkung' (from the parcel
-- index); bbox in WGS84. Prefix search: search_key >= ? AND search_key < ?.
-- Built by scripts/ingest/build_places.py.
CREATE TABLE IF NOT EXISTS places (
  kind TEXT NOT NULL,
  land TEXT NOT NULL,
  code TEXT NOT NULL,            -- AGS (gemeinde) or 4-digit Gemarkung number
  name TEXT NOT NULL,
  context TEXT NOT NULL,         -- Kreis / Land (gemeinde), municipality (gemarkung)
  search_key TEXT NOT NULL,
  minx REAL NOT NULL, miny REAL NOT NULL, maxx REAL NOT NULL, maxy REAL NOT NULL,
  PRIMARY KEY (kind, land, code, search_key)
);
CREATE INDEX IF NOT EXISTS idx_places_key ON places (search_key);
