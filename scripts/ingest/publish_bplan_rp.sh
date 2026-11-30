#!/usr/bin/env bash
# Publish Rheinland-Pfalz (ingested later into out-rp/): D1 rows, R2
# geometries (RP only), then rebuild + replace the national bplan_v1 tileset.
set -euo pipefail
cd "$(dirname "$0")"
DB_NAME=onesense-zoning ./load_d1.sh remote out-rp/sql-bplan-07
set -a
source /Users/benjamin/1sense/1sense-mcp/scripts/ingest/.r2.env
set +a
PY=/Users/benjamin/1sense/1sense-mcp/scripts/ingest/.venv/bin/python3
"$PY" upload_r2.py --src out-rp/r2 --workers 24
./build_bplan_tiles.sh out-fix/tiles/bplan_v1.pmtiles
"$PY" upload_tiles.py out-fix/tiles/bplan_v1.pmtiles
echo "RP published"
