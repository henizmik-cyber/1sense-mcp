-- Zoning foundation (dedicated D1 database "onesense-zoning", binding DB_ZONING).
-- Layer 2: one row per Bauleitplan — nationwide index of plan boundaries.
-- Every plan gets a row whether or not its content is vectorized; `level`
-- says which ('content' = Festsetzungen in bplan_zones, 'boundary' = outline
-- + link only).
CREATE TABLE IF NOT EXISTS bplan_plans (
  plan_id TEXT PRIMARY KEY,
  land TEXT NOT NULL,            -- Bundesland prefix ("02" Hamburg …)
  name TEXT,                     -- plan name/number as published
  municipality TEXT,
  plan_type TEXT,                -- 'BP' Bebauungsplan, 'FP' Flächennutzungsplan, 'SO' sonstige
  status TEXT,                   -- legal status in the source's wording (e.g. "festgesetzt")
  stichtag TEXT,                 -- date of legal effect (ISO) where the source states one
  level TEXT NOT NULL,           -- 'content' | 'boundary'
  link TEXT,                     -- plan document / portal URL where published
  source TEXT,                   -- provenance + license short line
  minx REAL, miny REAL, maxx REAL, maxy REAL,
  geometry_key TEXT              -- R2: geo/bplan/<land>/<plan_id>.json (Geltungsbereich)
);
CREATE INDEX IF NOT EXISTS idx_bplan_plans_bbox ON bplan_plans (minx, maxx, miny, maxy);
CREATE INDEX IF NOT EXISTS idx_bplan_plans_land ON bplan_plans (land);
CREATE INDEX IF NOT EXISTS idx_bplan_plans_muni ON bplan_plans (municipality);

-- Layer 1: vectorized Festsetzungen (XPlanung BP_BaugebietsTeilflaeche and
-- kin) for plans whose content is openly digitized. Missing values stay NULL —
-- a plan can set no GRZ/GFZ, and absence is stated, never invented.
CREATE TABLE IF NOT EXISTS bplan_zones (
  zone_id TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL,         -- -> bplan_plans.plan_id
  land TEXT NOT NULL,
  art_der_nutzung TEXT,          -- besondere Art der baulichen Nutzung (WA, WR, MI, GE, GI, SO …)
  allg_nutzung TEXT,             -- allgemeine Art der baulichen Nutzung, decoded
  grz REAL,                      -- Grundflächenzahl
  gfz REAL,                      -- Geschossflächenzahl
  max_floors INTEGER,            -- Zahl der Vollgeschosse (Z) where stated
  minx REAL, miny REAL, maxx REAL, maxy REAL,
  geometry_key TEXT              -- R2: geo/bplan/<land>/zones/<zone_id>.json
);
CREATE INDEX IF NOT EXISTS idx_bplan_zones_bbox ON bplan_zones (minx, maxx, miny, maxy);
CREATE INDEX IF NOT EXISTS idx_bplan_zones_plan ON bplan_zones (plan_id);
CREATE INDEX IF NOT EXISTS idx_bplan_zones_land ON bplan_zones (land);
