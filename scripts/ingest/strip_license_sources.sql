-- One-off: drop the license suffixes from stored source strings (pairs with
-- migrations-zoning/0003). Idempotent. instr() instead of LIKE: D1 caps
-- LIKE pattern length.
UPDATE bplan_plans
   SET source = 'Geltungsbereiche der Bauleitpläne in Deutschland © Minonexus GmbH, CC BY 4.0 (Zusammenstellung kommunaler Quellen)'
 WHERE instr(source, 'Geometrie nach Lizenz der Quelle:') > 0;
UPDATE bplan_plans
   SET source = 'Geplante Bodennutzung Bebauungspläne, LVGL Saarland / Gemeinden (Nutzung frei, Urheberrecht vorbehalten)'
 WHERE land = '10' AND instr(source, 'Lizenz angenommen') > 0;
UPDATE bplan_plans
   SET source = 'DiPlanPortal Bayern / Gemeinden'
 WHERE land = '09' AND source = 'DiPlanPortal Bayern / Gemeinden (Lizenz angenommen)';
