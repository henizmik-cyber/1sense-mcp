#!/usr/bin/env bash
# Second pass after the rechtscharakter fix: load the corrected content Länder
# (out-fix/) into onesense-zoning, upload their geometries, and replace the
# bplan_v1 tileset. INSERT OR REPLACE + deterministic ids make this a clean
# superset of the first pass (plans flip boundary -> content, zones are added).
set -euo pipefail
cd "$(dirname "$0")"
for L in 01 02 04 15; do
  echo "== loading fix $L"
  DB_NAME=onesense-zoning ./load_d1.sh remote "out-fix/sql-bplan-$L"
done
set -a
source /Users/benjamin/1sense/1sense-mcp/scripts/ingest/.r2.env
set +a
PY=/Users/benjamin/1sense/1sense-mcp/scripts/ingest/.venv/bin/python3
"$PY" upload_r2.py --src out-fix/r2 --workers 24
"$PY" upload_tiles.py out-fix/tiles/bplan_v1.pmtiles
echo "fix pass done"
