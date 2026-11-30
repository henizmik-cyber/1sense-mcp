-- Saved map filters per account (Clerk user id only): the filter panel's state
-- as small JSON (chips, ranges, sort), applied again with one click.
CREATE TABLE IF NOT EXISTS saved_filters (
  user_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  state TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, id)
);
