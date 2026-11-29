#!/usr/bin/env bash
# Upload the bplan geometry tree (out/r2/geo/bplan/**) and the bplan_v1
# tileset to the onesense-geo bucket. Credentials: the shared .r2.env from
# the main checkout's scripts/ingest (not committed).
set -euo pipefail
cd "$(dirname "$0")"
set -a
source /Users/benjamin/1sense/1sense-mcp/scripts/ingest/.r2.env
set +a
PY=/Users/benjamin/1sense/1sense-mcp/scripts/ingest/.venv/bin/python3
"$PY" upload_r2.py --workers 24
"$PY" upload_tiles.py out/tiles/bplan_v1.pmtiles
echo "r2 upload done"
