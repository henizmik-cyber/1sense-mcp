-- Search result sets: a snapshot of one search (criteria + matching parcels)
-- under an unguessable short id, so a chat search can hand its results to
-- the map (https://1sensedata.com/map?s=<id>) and the link can be shared.
-- Rows hold open parcel facts only (no owner data). Expired sets are
-- deleted by the daily retention job (src/lib/retention.ts).
CREATE TABLE IF NOT EXISTS result_sets (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  source TEXT NOT NULL,
  criteria TEXT NOT NULL,
  summary TEXT NOT NULL,
  coverage_note TEXT,
  rows TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_result_sets_expires ON result_sets (expires_at);
