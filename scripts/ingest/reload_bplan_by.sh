#!/usr/bin/env bash
# Bayern pass: re-ingest (DiPlanPortal + RIWA Kreis/Gemeinde layers +
# deduplicated Minonexus), replace every Bavarian
# row in D1 (the interim load had a different dedup set), upload geometries.
# Rebuild + upload the tileset afterwards with build_bplan_tiles.sh.
set -euo pipefail
cd "$(dirname "$0")"
PY=/Users/benjamin/1sense/1sense-mcp/scripts/ingest/.venv/bin/python3
START=$(date +%s)
# R2 files are kept: write_geojson leaves unchanged ones untouched, so the
# NEWER_THAN upload below only sends new/changed geometries.
rm -rf out-gap/sql-bplan-09 out-gap/tiles/bplan_09.ndjson
"$PY" -W ignore ingest_bplan.py --land 09 --out out-gap
npx wrangler d1 execute onesense-zoning --remote --command "DELETE FROM bplan_plans WHERE land = '09'" >/dev/null
NEWER_THAN="$START" ./publish_bplan_gap.sh 09
echo "Bayern reloaded"
