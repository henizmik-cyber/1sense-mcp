#!/usr/bin/env bash
# Second pass for the content Länder (out-fix/): corrected Festsetzung filter
# and document links. INSERT OR REPLACE + deterministic ids make this a clean
# superset of the first pass (plans flip boundary -> content, zones are added).
#   load_bplan_fix.sh            # D1 + R2 geometries + tileset
#   load_bplan_fix.sh --d1-only  # D1 rows only (geometry unchanged)
set -euo pipefail
cd "$(dirname "$0")"
for L in 01 02 04 15; do
  echo "== loading fix $L"
  DB_NAME=onesense-zoning ./load_d1.sh remote "out-fix/sql-bplan-$L"
done
if [ "${1:-}" = "--d1-only" ]; then
  echo "fix pass done (D1 only)"
  exit 0
fi
set -a
source /Users/benjamin/1sense/1sense-mcp/scripts/ingest/.r2.env
set +a
PY=/Users/benjamin/1sense/1sense-mcp/scripts/ingest/.venv/bin/python3
"$PY" upload_r2.py --src out-fix/r2 --workers 24
"$PY" upload_tiles.py out-fix/tiles/bplan_v1.pmtiles
echo "fix pass done"
