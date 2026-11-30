# Refreshing the data

The Land sources update on their own schedules (ALKIS extracts every few
weeks to months, Bodenrichtwerte with each Stichtag, LoD2 about yearly). The
update dates are listed per source in [germany-sources.md](germany-sources.md).
Nothing here runs on a schedule; whether and how often to automate this is an
owner's decision.

All commands run from `scripts/ingest/`.

## Parcels, one Land

```bash
./refresh.sh 07
```

This runs `download ingest diff load upload` for Rheinland-Pfalz:

| Stage | What it does |
|---|---|
| download | Fetches the source again: `download_lands.py` for SH, HE, BW, SL, BE and TH. For the other Länder it prints where the files go, and the URLs are in germany-sources.md. |
| ingest | Runs `ingest_land.py` with that Land's flags (CRS, axis order, GML/OGR). It keeps the previous SQL output as `out/sql-NN.prev`. |
| diff | Writes `out/sql-NN-prune/prune.sql`, which deletes parcels that were in the previous load but are no longer in the source (merged or split Flurstücke). It applies nothing. |
| load | Loads `out/sql-NN` into the Land's D1 shard with `INSERT OR REPLACE`. |
| upload | Uploads the geometry files this run wrote to R2. For BW it also rebuilds the Zähler buckets. It needs `.r2.env`. |
| prune | Not part of the default run. Applies `prune.sql`. Review the file first, because these deletes are permanent. |

Stages can be run on their own, for example `./refresh.sh 07 load`. Each one
is safe to re-run.

## Germany-wide steps after a Land refresh

```bash
./refresh.sh all places   # Gemeinde search keys + Gemarkung names
./refresh.sh all tiles    # next parcels_vN.pmtiles, uploaded to R2
```

**One Land only (faster than the full rebuild):** build that Land's tiles
with the same tippecanoe options, drop its old features from the current
tileset by id prefix, then join. `tile-join -j` filters every input, so the
filter step and the join are separate (example: Saarland, prefix `10`):

```bash
cd out/tiles
tippecanoe -o parcels_10_part.pmtiles -l parcels -Z13 -z16 -q --force --read-parallel \
  --drop-densest-as-needed --coalesce-densest-as-needed --detect-shared-borders \
  --temporary-directory "$PWD/tmp" parcels_attr_10.ndjson
tile-join -o parcels_vN_without10.pmtiles --force -q --no-tile-size-limit -pk \
  -j '{"parcels":["any",["<","id","10"],[">=","id","11"]]}' parcels_vN.pmtiles
tile-join -o parcels_vM.pmtiles --force -q --no-tile-size-limit -pk \
  parcels_vN_without10.pmtiles parcels_10_part.pmtiles
```

At z13 the joined Land keeps slightly more parcels than a full build (its
density is thinned on its own); higher zooms are identical.

After `tiles`, change `src/map-page.ts` from `parcels_vN` to the new version
and deploy. A new file name is what makes browsers and the edge cache stop
serving the old tiles. The tileset is built from `out/tiles/parcels_attr_*.ndjson`
(parcels with filter attributes, written by `derive_attributes.py`), so run
that for every refreshed Land first.

### Search bar index

`places` also rebuilds the map's search index (table `places`, main DB):

- `build_places.py`: Gemeinden from VG250 and Gemarkungen aggregated from
  the parcel shards (name + bounding box). It writes `out/sql-search-places`.
- `build_plz.py`: postcode areas from OpenStreetMap `boundary=postal_code`
  (extract command in the script header) and GeoNames points for PO-box and
  bulk-recipient codes. Labels come from VG250 Gemeinde names. The GeoNames
  place names are never used, because for business postcodes they list
  recipients. It writes `out/sql-plz`.

After loading, bump `PLACES_VERSION` in `src/map-api.ts` and deploy. The
suggestions are edge-cached for a day under a versioned key.

### Gemarkung names

The `places` stage reads its names from `out/gem/*.csv`. Five Länder carry
only the Gemarkung number in their parcel source, so their names come from
`extract_gemarkungen.py`:

```bash
.venv/bin/python extract_gemarkungen.py nas downloads/hh -o out/gem/hh.csv       # AX_Gemarkung catalog
.venv/bin/python extract_gemarkungen.py nas downloads/he_nas -o out/gem/he.csv
.venv/bin/python extract_gemarkungen.py nas downloads/sn_nas -o out/gem/sn.csv
.venv/bin/python extract_gemarkungen.py inspire downloads/rp/dlkm_cp.zip -o out/gem/rp.csv
.venv/bin/python extract_gemarkungen.py thfeed -o out/gem/th.csv                 # ATOM entry titles
xargs .venv/bin/python extract_gemarkungen.py slwfs -o out/gem/sl.csv < out/gem/sl_numbers.txt
```

## Bodenrichtwerte and 3D buildings

- **Bodenrichtwerte:** run `ingest_brw_land.py --land NN`, then
  `./load_d1.sh remote out/sql-brw-NN` against the main DB. Then rebuild
  `brw_vN.pmtiles` from `out/tiles/brw*.ndjson`. When the Stichtag changes,
  update it in `BRW_LANDS` (`src/lib/coverage.ts`).
- **Bavaria land use (Tatsächliche Nutzung):** download the Komplettdatensatz
  (`Nutzung_kreis.gpkg`, ~5.4 GB, updated monthly, CC BY 4.0) as described
  in `build_by_landuse.py`, then run `build_by_landuse.py --version N`,
  upload `out/tiles/landuse_by_vN.pmtiles` with `upload_tiles.py` and switch
  the version in `src/map-page.ts`. These are land-use areas, not parcels:
  Bavaria's parcel data stays not open.
- **3D buildings:** run `ingest_lod2_land.py --land NN`. Then rebuild
  `buildings_vN.pmtiles` from `out/tiles/lod2*` and switch the version in
  `src/map-page.ts`.
