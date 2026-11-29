#!/usr/bin/env bash
# Load every Land's bplan SQL batches into the onesense-zoning D1 database.
set -euo pipefail
cd "$(dirname "$0")"
for L in 01 02 04 05 08 11 12 13 14 15 16; do
  echo "== loading $L"
  DB_NAME=onesense-zoning ./load_d1.sh remote "out/sql-bplan-$L"
done
echo "all loaded"
