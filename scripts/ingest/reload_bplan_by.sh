#!/usr/bin/env bash
# Final Bayern pass once downloads/bplan_09/diplan_details.ndjson is complete:
# re-ingest (full DiPlan set + deduplicated Minonexus), replace every Bavarian
# row in D1 (the interim load had a different dedup set), upload geometries.
# Rebuild + upload the tileset afterwards with build_bplan_tiles.sh.
set -euo pipefail
cd "$(dirname "$0")"
PY=/Users/benjamin/1sense/1sense-mcp/scripts/ingest/.venv/bin/python3
START=$(date +%s)
rm -rf out-gap/sql-bplan-09 out-gap/r2/geo/bplan/09 out-gap/tiles/bplan_09.ndjson
"$PY" -W ignore ingest_bplan.py --land 09 --out out-gap
npx wrangler d1 execute onesense-zoning --remote --command "DELETE FROM bplan_plans WHERE land = '09'" >/dev/null
NEWER_THAN="$START" ./publish_bplan_gap.sh 09
echo "Bayern reloaded"
