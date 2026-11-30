-- License clearance per plan. 'open': the source states an open license
-- (dl-de, CC BY, CC0 …). 'assumed': loaded for an internal, non-public build
-- on the assumption that a license is obtained (CC BY-ND, no stated license,
-- §5 UrhG theories, Minonexus geometries of such sources). Anything public
-- must filter `license_status = 'open'` until each source is cleared.
ALTER TABLE bplan_plans ADD COLUMN license_status TEXT NOT NULL DEFAULT 'open';
CREATE INDEX IF NOT EXISTS idx_bplan_plans_license ON bplan_plans (license_status);
