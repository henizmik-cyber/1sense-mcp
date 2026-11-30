#!/usr/bin/env bash
# Upload the national bplan tileset (built by build_bplan_tiles.sh).
set -euo pipefail
cd "$(dirname "$0")"
set -a
source /Users/benjamin/1sense/1sense-mcp/scripts/ingest/.r2.env
set +a
/Users/benjamin/1sense/1sense-mcp/scripts/ingest/.venv/bin/python3 upload_tiles.py "${1:-out-fix/tiles/bplan_v1.pmtiles}"
