#!/usr/bin/env bash
# Niedersachsen pass with Hannover (downloads/bplan_03/hannover_*, from
# download_bplan.py --land 03): re-ingest (Hannover + deduplicated Minonexus),
# replace every Lower Saxon row in D1, upload geometries.
# Rebuild + upload the tileset afterwards with build_bplan_tiles.sh.
set -euo pipefail
cd "$(dirname "$0")"
PY=/Users/benjamin/1sense/1sense-mcp/scripts/ingest/.venv/bin/python3
START=$(date +%s)
# R2 files are kept: write_geojson leaves unchanged ones untouched, so the
# NEWER_THAN upload below only sends new/changed geometries.
rm -rf out-gap/sql-bplan-03 out-gap/tiles/bplan_03.ndjson
"$PY" -W ignore ingest_bplan.py --land 03 --out out-gap
npx wrangler d1 execute onesense-zoning --remote --command "DELETE FROM bplan_plans WHERE land = '03'" >/dev/null
NEWER_THAN="$START" ./publish_bplan_gap.sh 03
echo "Niedersachsen reloaded"
