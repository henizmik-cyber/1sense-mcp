#!/usr/bin/env bash
# Refresh one Land's parcels (or the shared lookups/tiles) from its open source.
#
#   scripts/ingest/refresh.sh <land> [stage ...]     # run from scripts/ingest
#   scripts/ingest/refresh.sh 07                       # all parcel stages for RP
#   scripts/ingest/refresh.sh 07 ingest load           # just some stages
#   scripts/ingest/refresh.sh all places tiles         # Germany-wide stages
#
# Parcel stages, in order (default: download ingest diff load upload):
#   download  fetch the source again (download_lands.py where it has a
#             downloader; otherwise the URL in docs/germany-sources.md)
#   ingest    ingest_land.py with the flags this Land needs; the previous
#             SQL output is kept as out/sql-NN.prev for the diff
#   diff      writes out/sql-NN-prune/prune.sql: DELETEs for parcels that were
#             in the previous load but are gone from the new source (merged or
#             split Flurstücke). Not applied unless you run the prune stage.
#   load      load out/sql-NN into the Land's D1 shard (INSERT OR REPLACE)
#   prune     apply the prune.sql written by diff (deletes rows: review first)
#   upload    upload geometry files written by this run to R2 (S3 mode,
#             needs scripts/ingest/.r2.env); BW also re-splits its buckets
# Germany-wide stages (land "all"):
#   places    rebuild + load the municipalities/gemarkungen lookups
#   tiles     rebuild parcels.pmtiles from every out/tiles/parcels*.ndjson as
#             the next parcels_vN; switch src/map-page.ts to it and deploy
#
# Nothing here is scheduled. Every stage is safe to re-run.
set -euo pipefail
cd "$(dirname "$0")"

LAND="${1:?usage: refresh.sh <land|all> [stage ...]}"
shift || true
PY=".venv/bin/python -u"

# Flags each Land's ingest needs (as used for the 2026-11 rollout).
ingest_args() {
  case "$1" in
    01) echo "--src downloads/sh --mode gml --crs 25832" ;;
    02) echo "--src downloads/hh --mode gml --crs 25832" ;;  # raw NAS
    03) echo "--src downloads/ni" ;;
    04) echo "--src downloads/hb" ;;
    06) echo "--src downloads/he_nas --mode gml --crs 25832" ;;
    07) echo "--src downloads/rp --mode gml --crs 4258 --axis latlon" ;;  # INSPIRE
    08) echo "--src downloads/bw" ;;
    10) echo "--src downloads/sl --mode gml --crs 4258 --axis latlon" ;;  # INSPIRE
    11) echo "--src downloads/be --mode gml --crs 25833" ;;
    12) echo "--src downloads/bb" ;;
    13) echo "--src downloads/mv --crs 25833" ;;
    14) echo "--src downloads/sn_nas --mode gml --crs 25833" ;;
    15) echo "--src downloads/st --mode gml --crs 25832" ;;
    16) echo "--src downloads/th --mode gml --crs 25832" ;;  # INSPIRE, UTM
    05) echo "NRW uses ingest_parcels.py --all" ;;
    *) echo "" ;;
  esac
}

shard_db() {
  case "$1" in
    05) echo onesense ;;
    01|02|03|04|13) echo onesense-p-north ;;
    06|07|10) echo onesense-p-west ;;
    08) echo onesense-p-bw ;;
    11|12|14|15|16) echo onesense-p-east ;;
    *) echo "" ;;
  esac
}

downloader() {
  case "$1" in
    01) echo sh ;; 06) echo he ;; 08) echo bw ;; 10) echo sl ;; 11) echo be ;; 16) echo th ;;
    *) echo "" ;;
  esac
}

sql_dir() { [ "$1" = 05 ] && echo out/sql || echo "out/sql-$1"; }

stage_download() {
  local d; d=$(downloader "$LAND")
  if [ -n "$d" ]; then
    $PY download_lands.py "$d"
  else
    echo "Land $LAND: no scripted downloader — fetch the files listed in" \
         "docs/germany-sources.md into $(ingest_args "$LAND" | awk '{print $2}')."
  fi
}

stage_ingest() {
  local dir; dir=$(sql_dir "$LAND")
  if [ -d "$dir" ]; then rm -rf "$dir.prev"; mv "$dir" "$dir.prev"; fi
  date +%s > "out/.refresh-$LAND-started"
  if [ "$LAND" = 05 ]; then
    $PY ingest_parcels.py --all
  else
    # shellcheck disable=SC2046
    $PY ingest_land.py --land "$LAND" $(ingest_args "$LAND")
  fi
}

ids_of() {  # parcel ids in a SQL dir, one per line, sorted
  grep -ho "^('[^']*'" "$1"/parcels_*.sql 2>/dev/null | cut -c3- | sed "s/'$//" | sort -u
}

stage_diff() {
  local dir; dir=$(sql_dir "$LAND")
  [ -d "$dir.prev" ] || { echo "no $dir.prev — nothing to diff"; return; }
  mkdir -p "$dir-prune"
  comm -23 <(ids_of "$dir.prev") <(ids_of "$dir") > "$dir-prune/gone.txt"
  local n; n=$(wc -l < "$dir-prune/gone.txt" | tr -d ' ')
  : > "$dir-prune/prune.sql"
  split -l 200 "$dir-prune/gone.txt" "$dir-prune/part_"
  for f in "$dir-prune"/part_*; do
    [ -e "$f" ] || continue
    printf "DELETE FROM parcels WHERE id IN (%s);\n" \
      "$(sed "s/'/''/g; s/.*/'&'/" "$f" | paste -sd, -)" >> "$dir-prune/prune.sql"
    rm "$f"
  done
  echo "$n parcels gone from the source; review $dir-prune/prune.sql, then run the prune stage."
}

stage_load() { DB_NAME=$(shard_db "$LAND") ./load_d1.sh remote "$(sql_dir "$LAND")"; }

stage_prune() {
  local f; f="$(sql_dir "$LAND")-prune/prune.sql"
  [ -s "$f" ] || { echo "nothing to prune"; return; }
  (cd ../.. && npx wrangler d1 execute "$(shard_db "$LAND")" --remote --file "scripts/ingest/$f")
}

stage_upload() {
  [ -f .r2.env ] || { echo "scripts/ingest/.r2.env missing (R2 S3 credentials)"; exit 2; }
  set -a; . ./.r2.env; set +a
  local since; since=$(cat "out/.refresh-$LAND-started" 2>/dev/null || echo 0)
  $PY upload_r2.py --newer-than "$since"
  if [ "$LAND" = 08 ]; then
    $PY split_bw_geometry.py && $PY upload_r2.py --src out/r2-bw-split --newer-than "$since"
  fi
}

stage_places() {
  $PY build_place_names.py --gemarkungen out/gem/*.csv
  ./load_d1.sh remote out/sql-places
  # Search-bar index: Gemeinden (VG250) + Gemarkungen (from D1), then PLZ.
  $PY build_places.py --refresh && DB_NAME=onesense ./load_d1.sh remote out/sql-search-places
  $PY build_plz.py && DB_NAME=onesense ./load_d1.sh remote out/sql-plz
  echo "Bump PLACES_VERSION in src/map-api.ts and deploy, so the edge cache drops old suggestions."
}

stage_tiles() {
  local cur next
  cur=$(grep -o 'parcels_v[0-9]*\.pmtiles' ../../src/map-page.ts | head -1 | grep -o '[0-9]*' || echo 1)
  next=$((cur + 1))
  (cd out/tiles && mkdir -p tmp && tippecanoe -o "parcels_v$next.pmtiles" -l parcels -Z13 -z16 -q --force \
     --read-parallel --drop-densest-as-needed --coalesce-densest-as-needed \
     --detect-shared-borders --temporary-directory tmp parcels_attr_*.ndjson)
  set -a; . ./.r2.env; set +a
  $PY upload_tiles.py "out/tiles/parcels_v$next.pmtiles"
  echo "Uploaded parcels_v$next.pmtiles — switch src/map-page.ts from parcels_v$cur, then deploy."
}

if [ "$LAND" = all ]; then
  if [ $# -gt 0 ]; then STAGES=("$@"); else STAGES=(places); fi
else
  [ -n "$(shard_db "$LAND")" ] || { echo "unknown or uncovered Land $LAND (Bayern 09 has no open parcels)"; exit 2; }
  if [ $# -gt 0 ]; then STAGES=("$@"); else STAGES=(download ingest diff load upload); fi
fi

for s in "${STAGES[@]}"; do
  echo "== Land $LAND: $s"
  "stage_$s"
done
