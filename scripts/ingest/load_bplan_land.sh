#!/usr/bin/env bash
# Load one Land's bplan SQL into onesense-zoning.
#   load_bplan_land.sh 05 [out-dir]     (default out-dir: out)
set -euo pipefail
cd "$(dirname "$0")"
LAND="$1"
DIR="${2:-out}"
DB_NAME=onesense-zoning ./load_d1.sh remote "$DIR/sql-bplan-$LAND"
