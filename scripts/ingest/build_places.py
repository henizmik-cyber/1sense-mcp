"""Place index for the map's search bar (main DB table `places`):

  gemeinde   every German municipality, Bavaria included — VG250
             (© GeoBasis-DE / BKG, dl-de/by-2-0): name, Kreis, bbox
  gemarkung  every Gemarkung with parcels in D1: name (parcels.gemarkung_name,
             else the `gemarkungen` table), the municipality it lies in, and
             the bbox of its parcel centroids (one GROUP BY per id range on
             each shard, so no query scans a whole shard)

search_key is folded the same way as src/lib/place-search.ts (lowercase,
ä->ae ö->oe ü->ue ß->ss, '-' -> ' ', whitespace collapsed), with the
prefix/suffix-stripped variants of build_place_names.search_keys.

  python build_places.py            -> out/places/places.csv, out/sql-search-places/*.sql
  python build_places.py --refresh  (re-query D1 instead of the cached chunks)
"""
from __future__ import annotations

import argparse
import csv
import json
import subprocess
import time
from pathlib import Path

import shapely

from build_place_names import search_keys

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
VG250 = HERE / "downloads" / "vg250" / "vg250_ebenen_0101" / "DE_VG250.gpkg"
OUT = HERE / "out" / "places"
SQL = HERE / "out" / "sql-search-places"
SHARDS = {"05": "onesense", "01": "onesense-p-north", "02": "onesense-p-north",
          "03": "onesense-p-north", "04": "onesense-p-north", "13": "onesense-p-north",
          "06": "onesense-p-west", "07": "onesense-p-west", "10": "onesense-p-west",
          "08": "onesense-p-bw", "11": "onesense-p-east", "12": "onesense-p-east",
          "14": "onesense-p-east", "15": "onesense-p-east", "16": "onesense-p-east"}
LAND_NAMES = {"01": "Schleswig-Holstein", "02": "Hamburg", "03": "Niedersachsen", "04": "Bremen",
              "05": "Nordrhein-Westfalen", "06": "Hessen", "07": "Rheinland-Pfalz",
              "08": "Baden-Württemberg", "09": "Bayern", "10": "Saarland", "11": "Berlin",
              "12": "Brandenburg", "13": "Mecklenburg-Vorpommern", "14": "Sachsen",
              "15": "Sachsen-Anhalt", "16": "Thüringen"}
ROWS_PER_STATEMENT = 200
FOLD = str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss", "-": " "})


def fold(s: str) -> str:
    return " ".join(s.lower().translate(FOLD).split())


def keys_for(name: str) -> list[str]:
    out = []
    for k in [name, *search_keys(name)]:
        f = fold(k)
        if f and f not in out:
            out.append(f)
    return out


def d1(db: str, sql: str) -> list[dict]:
    """One read query; retried with backoff (a bulk load may be running)."""
    for attempt in range(6):
        res = subprocess.run(["npx", "wrangler", "d1", "execute", db, "--remote", "--json",
                              "--command", sql], cwd=ROOT, capture_output=True, text=True)
        if res.returncode == 0:
            return json.loads(res.stdout)[0]["results"]
        time.sleep(15 * 2 ** attempt)
    raise RuntimeError(res.stderr[-500:] or res.stdout[-500:])


def ogr_features(layer: str):
    res = subprocess.run(["ogr2ogr", "-f", "GeoJSONSeq", "/vsistdout/", str(VG250), "-t_srs",
                          "EPSG:4326", "-where", "GF = 4", "-select", "AGS,GEN,BEZ", layer],
                         check=True, capture_output=True, text=True)
    for line in res.stdout.splitlines():
        yield json.loads(line)


def gemeinden() -> list[dict]:
    kreise = {}
    for f in ogr_features("vg250_krs"):
        p = f["properties"]
        # "Kreis Gütersloh", "Landkreis Northeim", but "Saale-Orla-Kreis",
        # "Region Hannover" and kreisfreie Städte as named.
        if p["BEZ"] in ("Kreisfreie Stadt", "Stadtkreis") or "kreis" in p["GEN"].lower() \
                or p["GEN"].lower().startswith(("region", "städteregion", "regionalverband")):
            kreise[p["AGS"][:5]] = p["GEN"]
        else:
            kreise[p["AGS"][:5]] = f'{p["BEZ"]} {p["GEN"]}'

    merged: dict[str, dict] = {}
    for f in ogr_features("vg250_gem"):
        p = f["properties"]
        g = shapely.from_geojson(json.dumps(f["geometry"]))
        m = merged.setdefault(p["AGS"], {"name": p["GEN"], "geoms": []})
        m["geoms"].append(g)
    rows = []
    for ags, m in merged.items():
        x0, y0, x1, y1 = shapely.bounds(shapely.union_all(m["geoms"]))
        land = ags[:2]
        kreis = kreise.get(ags[:5])
        ctx = kreis if kreis and fold(kreis) != fold(m["name"]) else LAND_NAMES.get(land, "")
        rows.append({"kind": "gemeinde", "land": land, "code": ags, "name": m["name"],
                     "context": ctx, "bbox": (x0, y0, x1, y1)})
    return rows


def gemarkungen(refresh: bool) -> list[dict]:
    OUT.mkdir(parents=True, exist_ok=True)
    names = {(r["land"], r["gemarkung_nr"]): r["name"]
             for r in d1("onesense", "SELECT land, gemarkung_nr, name FROM gemarkungen")}
    rows = []
    for land, db in SHARDS.items():
        cache = OUT / f"gem_{land}.json"
        if cache.exists() and not refresh:
            chunk_rows = json.loads(cache.read_text())
        else:
            chunk_rows = []
            for d in range(10):
                lo, hi = f"{land}{d}", f"{land}{d + 1}" if d < 9 else f"{land}:"
                chunk_rows += d1(db, (
                    "SELECT substr(id, 3, 4) g, MAX(gemarkung_name) name, MAX(municipality) muni, "
                    "MIN(centroid_lng) x0, MIN(centroid_lat) y0, MAX(centroid_lng) x1, "
                    f"MAX(centroid_lat) y1, count(*) n FROM parcels WHERE id >= '{lo}' AND id < '{hi}' "
                    "GROUP BY 1"))
            cache.write_text(json.dumps(chunk_rows))
            print(f"{land}: {len(chunk_rows)} Gemarkungen", flush=True)
        for r in chunk_rows:
            name = r["name"] or names.get((land, r["g"]))
            if not name or r["x0"] is None:
                continue
            rows.append({"kind": "gemarkung", "land": land, "code": r["g"], "name": name,
                         "context": r["muni"] or LAND_NAMES[land],
                         "bbox": (r["x0"], r["y0"], r["x1"], r["y1"])})
    return rows


def q(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--refresh", action="store_true")
    a = ap.parse_args()
    places = gemeinden() + gemarkungen(a.refresh)
    values = []
    with (OUT / "places.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["kind", "land", "code", "name", "context", "search_key", "minx", "miny", "maxx", "maxy"])
        for p in places:
            bb = [round(v, 5) for v in p["bbox"]]
            for k in keys_for(p["name"]):
                w.writerow([p["kind"], p["land"], p["code"], p["name"], p["context"], k, *bb])
                values.append(f"({q(p['kind'])}, {q(p['land'])}, {q(p['code'])}, {q(p['name'])}, "
                              f"{q(p['context'])}, {q(k)}, {bb[0]}, {bb[1]}, {bb[2]}, {bb[3]})")
    SQL.mkdir(parents=True, exist_ok=True)
    for old in SQL.glob("*.sql"):
        old.unlink()
    head = ("INSERT OR REPLACE INTO places (kind, land, code, name, context, search_key, "
            "minx, miny, maxx, maxy) VALUES\n")
    stmts = [head + ",\n".join(values[i : i + ROWS_PER_STATEMENT]) + ";\n"
             for i in range(0, len(values), ROWS_PER_STATEMENT)]
    stmts.insert(0, "DELETE FROM places WHERE kind IN ('gemeinde', 'gemarkung');\n")
    for n, i in enumerate(range(0, len(stmts), 25), 1):
        (SQL / f"places_{n:04d}.sql").write_text("".join(stmts[i : i + 25]), encoding="utf-8")
    kinds = {}
    for p in places:
        kinds[p["kind"]] = kinds.get(p["kind"], 0) + 1
    print(f"places: {kinds}, {len(values)} rows with search keys")


if __name__ == "__main__":
    main()
