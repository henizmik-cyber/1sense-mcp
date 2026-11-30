"""Per-parcel filter attributes for search and the map, derived from data
already ingested (no new sources):

  use_class            asset class from the Bodenrichtwert zone the parcel's
                       interior point falls in (BRW-zone use, not the parcel's
                       actual use — ALKIS "tatsächliche Nutzung" is a later
                       upgrade). Null where no open BRW zone covers it.
  brw_eur_m2, brw_stand  that zone's value. Smallest containing zone wins;
                       zones sharing one outline (stacked uses, e.g. Acker /
                       Grünland / Wald in Rheinland-Pfalz) are ranked
                       building land > public > Acker > Grünland > other
                       farmland > other > forest, since the parcel's actual
                       use is not in the open data
  est_land_value_eur   area_m2 × brw_eur_m2 (an estimate, not a price)
  bldg_count           LoD2 buildings whose interior point lies in the parcel
  bldg_footprint_m2    their summed footprint
  bldg_floor_area_m2   estimated: footprint × max(1, round(height / 3 m))
  bldg_height_m        tallest building
  Building fields are null for Länder without LoD2 data (unknown, not zero).

Inputs: out/tiles/parcels[_NN].ndjson, out/tiles/brw[_NN].ndjson,
out/tiles/lod2[_NN]/*.ndjson. Outputs per Land:
  out/attrs/attrs_NN.csv                 -> make_attr_sql.py -> D1 shards
  out/tiles/parcels_attr_NN.ndjson       -> the next parcels_vN tileset

  python derive_attributes.py --land 03
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import re
import sys
import time
from pathlib import Path

import numpy as np
import shapely

TILES = Path(__file__).parent / "out" / "tiles"
ATTRS = Path(__file__).parent / "out" / "attrs"

# Länder whose LoD2 is complete; others get null building fields.
LOD2_COMPLETE = {"01", "02", "03", "04", "05", "06", "07", "08", "10", "11", "12", "13", "14", "15"}

# VBORIS Nutzungsart -> asset class.
CLASSES = {
    "residential": {"W", "WS", "WR", "WA", "WB", "WO"},
    "mixed": {"M", "MD", "MDW", "MI", "MU", "MK", "M1", "M2"},
    "commercial": {"G", "GE", "GI", "GP"},
    "special": {"S", "SE", "SO"},
    "public": {"GB", "GF"},
    "agricultural": {"LW", "L", "LF", "A", "GR", "EGA", "SK", "WG", "KUP"},
    "forest": {"F"},
}
CODE_CLASS = {c: k for k, codes in CLASSES.items() for c in codes}
KEYWORDS = [  # long labels some city sources use
    ("kleingarten", "other"), ("freizeitgarten", "other"), ("sport", "other"),
    ("friedhof", "other"), ("garage", "other"), ("gemeinbedarf", "public"),
    ("acker", "agricultural"), ("grünland", "agricultural"), ("landwirt", "agricultural"),
    ("forst", "forest"), ("wald", "forest"), ("dorfgebiet", "mixed"), ("misch", "mixed"),
    ("gemischt", "mixed"), ("kerngebiet", "mixed"), ("wohn", "residential"),
    ("gewerb", "commercial"), ("industrie", "commercial"), ("sonder", "special"),
]
# Tie-break between zones with the same outline (see the docstring).
TIE_RANK = {"residential": 0, "mixed": 0, "commercial": 0, "special": 0, "public": 1,
            "agricultural": 2.2, "other": 3, "forest": 4}


def tie_rank(code: str | None) -> float:
    cls = use_class(code)
    if cls is None:
        return 5
    head = re.split(r"[/\-]", code.strip().upper())[0]
    return {"A": 2.0, "GR": 2.1}.get(head, TIE_RANK.get(cls, 3)) if cls == "agricultural" else TIE_RANK.get(cls, 3)


SHORT = {"residential": "w", "mixed": "m", "commercial": "g", "special": "s",
         "public": "p", "agricultural": "a", "forest": "f", "other": "x"}


def use_class(code: str | None) -> str | None:
    if not code:
        return None
    text = code.strip()
    if len(text) > 6:  # a label, not a code
        low = text.lower()
        return next((cls for kw, cls in KEYWORDS if kw in low), "other")
    parts = re.split(r"[/\-]", text.upper())
    head = parts[0]
    if head == "LF" and len(parts) > 1:  # Berlin "LF-F", "LF-A"
        return "forest" if parts[1] == "F" else "agricultural"
    if head == "SF":  # Berlin "SF-KGA" etc.: sonstige Flächen
        return "other"
    return CODE_CLASS.get(head, CODE_CLASS.get(head.rstrip("0123456789"), "other"))


def split_feature(line: str) -> tuple[dict, str]:
    i = line.index(',"geometry":')
    props = json.loads(line[line.index('"properties":') + 13 : i])
    return props, line[i + 12 : line.rindex("}")]


def read_features(path: Path):
    props, geoms = [], []
    with path.open(encoding="utf-8") as fh:
        for line in fh:
            if line.strip():
                p, g = split_feature(line)
                props.append(p)
                geoms.append(g)
    return props, shapely.from_geojson(geoms, on_invalid="ignore")


def m2_per_deg2(lat: np.ndarray) -> np.ndarray:
    return (111_320.0 ** 2) * np.cos(np.radians(lat))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--land", required=True)
    a = ap.parse_args()
    land = a.land
    sfx = "" if land == "05" else f"_{land}"
    t0 = time.time()

    pprops, pgeoms = read_features(TILES / f"parcels{sfx}.ndjson")
    n = len(pprops)
    valid = ~shapely.is_missing(pgeoms)
    pts = shapely.point_on_surface(pgeoms)
    print(f"{land}: {n} parcels read ({time.time() - t0:.0f}s)", flush=True)

    # --- BRW zone join (smallest containing zone wins, like the tool) ---
    brw_val = np.full(n, np.nan)
    brw_stand = np.full(n, None, dtype=object)
    ucls = np.full(n, None, dtype=object)
    brw_file = TILES / f"brw{sfx}.ndjson"
    if brw_file.exists():
        zprops, zgeoms = read_features(brw_file)
        zarea = np.round(shapely.area(zgeoms), 12)
        zrank = np.array([tie_rank(zp.get("nutzungsart")) for zp in zprops])
        tree = shapely.STRtree(zgeoms)
        pi, zi = tree.query(pts, predicate="within")
        # per parcel: smallest zone first; same outline -> tie rank
        order = np.lexsort((zrank[zi], zarea[zi], pi))
        pi, zi = pi[order], zi[order]
        first = np.ones(len(pi), bool)
        first[1:] = pi[1:] != pi[:-1]
        for p, z in zip(pi[first], zi[first]):
            zp = zprops[z]
            brw_val[p] = zp.get("brw_eur_m2") if zp.get("brw_eur_m2") is not None else np.nan
            brw_stand[p] = zp.get("stand")
            ucls[p] = use_class(zp.get("nutzungsart"))
        print(f"{land}: BRW zone for {int(first.sum())} parcels ({time.time() - t0:.0f}s)", flush=True)

    # --- LoD2 buildings -> parcels ---
    has_bldg = land in LOD2_COMPLETE
    bcount = np.zeros(n, np.int32)
    bfoot = np.zeros(n)
    bfloor = np.zeros(n)
    bheight = np.zeros(n)
    if has_bldg:
        ptree = shapely.STRtree(pgeoms)
        files = sorted((TILES / ("lod2" if land == "05" else f"lod2_{land}")).glob("*.ndjson"))
        total = 0
        for k in range(0, len(files), 500):
            bprops, bgeoms = [], []
            for f in files[k : k + 500]:
                pr, ge = read_features(f)
                bprops += pr
                bgeoms.append(ge)
            if not bprops:
                continue
            bgeoms = np.concatenate(bgeoms)
            ok = ~shapely.is_missing(bgeoms)
            bgeoms, h = bgeoms[ok], np.array([p.get("h") or 0.0 for p in bprops])[ok]
            bpts = shapely.point_on_surface(bgeoms)
            area = shapely.area(bgeoms) * m2_per_deg2(shapely.get_y(bpts))
            bi, pi = ptree.query(bpts, predicate="within")
            np.add.at(bcount, pi, 1)
            np.add.at(bfoot, pi, area[bi])
            np.add.at(bfloor, pi, area[bi] * np.maximum(1, np.round(h[bi] / 3.0)))
            np.maximum.at(bheight, pi, h[bi])
            total += len(bi)
            print(f"{land}: buildings {k + 500}/{len(files)} files, {total} matched "
                  f"({time.time() - t0:.0f}s)", flush=True)

    # --- outputs ---
    ATTRS.mkdir(parents=True, exist_ok=True)
    rows = 0
    with (ATTRS / f"attrs_{land}.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["id", "use_class", "brw_eur_m2", "brw_stand", "est_land_value_eur",
                    "bldg_count", "bldg_footprint_m2", "bldg_floor_area_m2", "bldg_height_m"])
        for i, p in enumerate(pprops):
            if not valid[i]:
                continue
            brw = None if math.isnan(brw_val[i]) else round(float(brw_val[i]), 2)
            area = p.get("area_m2")
            value = round(area * brw) if (brw is not None and area) else None
            w.writerow([
                p["id"], ucls[i], brw, brw_stand[i], value,
                int(bcount[i]) if has_bldg else None,
                round(float(bfoot[i]), 1) if has_bldg else None,
                round(float(bfloor[i]), 1) if has_bldg else None,
                round(float(bheight[i]), 1) if has_bldg else None,
            ])
            rows += 1

    # Tile features: same lines, compact filter properties added.
    src = TILES / f"parcels{sfx}.ndjson"
    with src.open(encoding="utf-8") as fin, \
            (TILES / f"parcels_attr_{land}.ndjson").open("w", encoding="utf-8") as fout:
        i = 0
        for line in fin:
            if not line.strip():
                continue
            p, g = split_feature(line)
            if ucls[i]:
                p["u"] = SHORT[ucls[i]]
            if not math.isnan(brw_val[i]):
                p["b"] = round(float(brw_val[i]), 1)
                if p.get("area_m2"):
                    p["v"] = int(round(p["area_m2"] * brw_val[i], -2))
            if has_bldg:
                p["bc"] = int(bcount[i])
                if bcount[i]:
                    p["fa"] = int(round(bfloor[i]))
            fout.write('{"type":"Feature","properties":' + json.dumps(p, ensure_ascii=False,
                       separators=(",", ":")) + ',"geometry":' + g + "}\n")
            i += 1
    print(f"{land}: done, {rows} rows ({time.time() - t0:.0f}s)", flush=True)


if __name__ == "__main__":
    main()
