-- kreise: Kreis -> its Gemeinden (as stored in parcels.municipality), with
-- search keys ("Landkreis Region Hannover" -> "region hannover", "hannover").
-- search_parcels resolves a Kreis to its Gemeinden and then uses the
-- municipality index, instead of scanning a shard for a kreis value.
CREATE TABLE IF NOT EXISTS kreise (
  land TEXT NOT NULL,
  kreis TEXT NOT NULL,
  municipality TEXT NOT NULL,
  search_key TEXT NOT NULL,
  PRIMARY KEY (land, kreis, municipality, search_key)
);
CREATE INDEX IF NOT EXISTS idx_kreise_key ON kreise (search_key);
