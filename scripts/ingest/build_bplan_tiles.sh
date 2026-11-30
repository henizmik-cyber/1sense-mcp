#!/usr/bin/env bash
# Build the national bplan tileset from per-Land NDJSON. For each Land the
# newest pass wins: out-gap/ (HE/NI/SL/BY, assumed licenses) > out-rp/ (RP)
# > out-fix/ (corrected re-ingest) > out/ (first pass). Missing Länder are
# skipped.
#   scripts/ingest/build_bplan_tiles.sh [output.pmtiles]
set -euo pipefail
cd "$(dirname "$0")"
OUT="${1:-out-fix/tiles/bplan_v1.pmtiles}"
mkdir -p "$(dirname "$OUT")"
inputs=()
for L in 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16; do
  for d in out-gap out-rp out-fix out; do
    if [ -f "$d/tiles/bplan_$L.ndjson" ]; then
      inputs+=("$d/tiles/bplan_$L.ndjson")
      break
    fi
  done
done
cat "${inputs[@]}" > "$(dirname "$OUT")/bplan_all.ndjson"
tippecanoe -o "$OUT" -l bplan -Z8 -z14 -q --force \
  --coalesce-densest-as-needed --simplification=4 \
  "$(dirname "$OUT")/bplan_all.ndjson"
ls -la "$OUT"
