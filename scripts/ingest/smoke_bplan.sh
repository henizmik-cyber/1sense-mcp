#!/usr/bin/env bash
# Read-only live smoke test of the zoning data (D1 onesense-zoning + R2):
# runs the same bbox -> point-in-polygon -> Festsetzungen path as get_zoning
# for a few fixed points. Needs the R2 S3 credentials (.r2.env).
set -euo pipefail
cd "$(dirname "$0")"
ENV_FILE="${R2_ENV:-.r2.env}"
[ -f "$ENV_FILE" ] || ENV_FILE=/Users/benjamin/1sense/1sense-mcp/scripts/ingest/.r2.env
set -a
source "$ENV_FILE"
set +a
PY="${PY:-.venv/bin/python3}"
[ -x "$PY" ] || PY=/Users/benjamin/1sense/1sense-mcp/scripts/ingest/.venv/bin/python3
"$PY" smoke_bplan.py "$(cd ../.. && pwd)"
