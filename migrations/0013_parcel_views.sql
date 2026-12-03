-- Parcels an account without a paid plan has opened (at most ANON_PARCEL_LIMIT;
-- then 1Sense Pro). Kept until the account is deleted.
CREATE TABLE IF NOT EXISTS account_parcel_views (
  user_id TEXT NOT NULL,
  parcel_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, parcel_id)
);
