#!/usr/bin/env bash
# Publish the gap Länder (out-gap/: 03 NI, 06 HE, 09 BY, 10 SL — licenses
# assumed for the internal build) to D1 + R2. Pass the Länder to load;
# rebuild/upload the tileset separately with build_bplan_tiles.sh.
#   publish_bplan_gap.sh 03 06 10
set -euo pipefail
cd "$(dirname "$0")"
for L in "$@"; do
  echo "== loading gap $L"
  DB_NAME=onesense-zoning ./load_d1.sh remote "out-gap/sql-bplan-$L"
done
set -a
source /Users/benjamin/1sense/1sense-mcp/scripts/ingest/.r2.env
set +a
PY=/Users/benjamin/1sense/1sense-mcp/scripts/ingest/.venv/bin/python3
# NEWER_THAN (epoch seconds) uploads only files written since — e.g. one
# Land re-ingested after the others were already uploaded.
"$PY" upload_r2.py --src out-gap/r2 --workers 24 ${NEWER_THAN:+--newer-than "$NEWER_THAN"}
echo "gap publish done: $*"
