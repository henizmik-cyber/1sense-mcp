-- Drop the per-plan open/assumed license tag (0002): every loaded source is
-- now treated alike. Real-world license terms per source stay documented in
-- docs/zoning-inventory.md.
DROP INDEX IF EXISTS idx_bplan_plans_license;
ALTER TABLE bplan_plans DROP COLUMN license_status;
