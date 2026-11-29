-- Centre point per place (postcode areas use it for radius searches;
-- NULL for Gemeinden/Gemarkungen, where the bbox centre is used).
ALTER TABLE places ADD COLUMN cx REAL;
ALTER TABLE places ADD COLUMN cy REAL;
CREATE INDEX IF NOT EXISTS idx_places_kind_code ON places (kind, code);
