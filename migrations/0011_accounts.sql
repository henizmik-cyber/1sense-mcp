-- Accounts: what a signed-in user saves, keyed by the Clerk user id only
-- (no names or e-mail addresses here; Clerk holds the login data).
-- A saved search keeps its result set alive (expires_at moved far out) and
-- releases it again when the last save of it is removed.
CREATE TABLE IF NOT EXISTS saved_searches (
  user_id TEXT NOT NULL,
  set_id TEXT NOT NULL,
  name TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, set_id)
);
CREATE TABLE IF NOT EXISTS saved_parcels (
  user_id TEXT NOT NULL,
  parcel_id TEXT NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, parcel_id)
);
-- Paid plan state from Stripe webhooks (Checkout + customer portal).
CREATE TABLE IF NOT EXISTS subscriptions (
  user_id TEXT PRIMARY KEY,
  stripe_customer_id TEXT,
  stripe_subscription_id TEXT,
  status TEXT NOT NULL,
  current_period_end INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_customer ON subscriptions (stripe_customer_id);
