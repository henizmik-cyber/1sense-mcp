#!/usr/bin/env bash
# Build the national bplan tileset from per-Land NDJSON. A Land's file in
# out-fix/tiles (a corrected re-ingest) takes precedence over out/tiles.
#   scripts/ingest/build_bplan_tiles.sh [output.pmtiles]
set -euo pipefail
cd "$(dirname "$0")"
OUT="${1:-out-fix/tiles/bplan_v1.pmtiles}"
mkdir -p "$(dirname "$OUT")"
inputs=()
for L in 01 02 04 05 08 11 12 13 14 15 16; do
  if [ -f "out-fix/tiles/bplan_$L.ndjson" ]; then
    inputs+=("out-fix/tiles/bplan_$L.ndjson")
  else
    inputs+=("out/tiles/bplan_$L.ndjson")
  fi
done
cat "${inputs[@]}" > "$(dirname "$OUT")/bplan_all.ndjson"
tippecanoe -o "$OUT" -l bplan -Z8 -z14 -q --force \
  --coalesce-densest-as-needed --simplification=4 \
  "$(dirname "$OUT")/bplan_all.ndjson"
ls -la "$OUT"
