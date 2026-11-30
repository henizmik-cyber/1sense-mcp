"""Actual use (TN) per parcel by overlay, for Länder whose open ALKIS has no
pre-cut NutzungFlurstueck layer (Niedersachsen, Mecklenburg-Vorpommern, and
the NAS exports of Hamburg and Sachsen).

TN polygons are intersected with our own parcel polygons
(out/tiles/parcels_attr_NN.ndjson, WGS84). Shares are computed in WGS84: the
lon/lat area distortion is the same everywhere inside one parcel, so ratios
are exact enough; car-park m² = share × the parcel's surveyed area_m2.

Writes out/attrs/actual_NN.csv in the same format as derive_actual_use.py.

  python derive_actual_use_overlay.py --land 03
"""
from __future__ import annotations

import argparse
import csv
import glob
import multiprocessing as mp
import zipfile
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd
import pyogrio
import shapely

from derive_actual_use import ATTRS, DL, NAS_CODES, classify, split_combined

HERE = Path(__file__).parent
TILES = HERE / "out" / "tiles"
MV_ZIP = DL / "mv" / "AAA2Shape_LandMV.zip"
MV_LAYERS = ["41000_TN_Siedlung_F", "42000_TN_Verkehr_F", "43000_TN_Vegetation_F", "44000_TN_Gewaesser_F"]


def tn_ni() -> tuple[np.ndarray, np.ndarray]:
    geoms, codes = [], []
    for z in sorted(glob.glob(str(DL / "ni" / "lkr_*.gpkg.zip"))):
        inner = next(n for n in zipfile.ZipFile(z).namelist() if n.endswith(".gpkg"))
        df = pyogrio.read_dataframe(f"/vsizip/{z}/{inner}", layer="nutzung", columns=["tn__bez"]).to_crs(4326)
        codes += [classify(*split_combined(t)) for t in df["tn__bez"].fillna("")]
        geoms.append(df.geometry.values)
        print(f"  TN {Path(z).name}: {len(df)}", flush=True)
    return np.concatenate([np.asarray(g) for g in geoms]), np.array(codes)


def tn_mv() -> tuple[np.ndarray, np.ndarray]:
    geoms, codes = [], []
    for layer in MV_LAYERS:
        src = f"/vsizip/{MV_ZIP}/{layer}.shp"
        cols = [c for c in ("OBJEKTART", "FKT_TXT", "VEG_TXT") if c in pyogrio.read_info(src)["fields"]]
        df = pyogrio.read_dataframe(src, columns=cols).to_crs(4326)
        fkt = df.get("FKT_TXT", pd.Series([""] * len(df))).fillna("")
        veg = df.get("VEG_TXT", pd.Series([""] * len(df))).fillna("")
        codes += [classify(o, f or v) for o, f, v in zip(df["OBJEKTART"], fkt, veg)]
        geoms.append(df.geometry.values)
        print(f"  TN {layer}: {len(df)}", flush=True)
    return np.concatenate([np.asarray(g) for g in geoms]), np.array(codes)


NAS_CRS = {"02": 25832, "14": 25833, "06": 25832}  # the NAS driver leaves the CRS unset


def tn_nas(land: str) -> tuple[np.ndarray, np.ndarray]:
    """GeoPackages written by nas_tn_extract.py (one per NAS file, layers = AX_ classes)."""
    geoms, codes = [], []
    for g in sorted(glob.glob(str(HERE / "out" / "tn" / land / "*.gpkg"))):
        if Path(g).stat().st_size == 0:
            continue
        for layer, _ in pyogrio.list_layers(g):
            fields = pyogrio.read_info(g, layer=layer)["fields"]
            col = "vegetationsmerkmal" if layer == "AX_Landwirtschaft" and "vegetationsmerkmal" in fields \
                else "funktion" if "funktion" in fields else None
            df = pyogrio.read_dataframe(g, layer=layer, columns=[col] if col else [])
            if not len(df):
                continue
            if df.crs is None:
                df = df.set_crs(NAS_CRS.get(land, 25832))
            df = df.to_crs(4326)
            vals = df[col].tolist() if col else [None] * len(df)
            codes += [classify(layer, NAS_CODES.get((layer, int(v)), "") if v == v and v is not None else "")
                      for v in vals]
            geoms.append(df.geometry.values)
    print(f"  TN from {land} NAS: {len(codes)}", flush=True)
    return np.concatenate([np.asarray(g) for g in geoms]), np.array(codes)


# Open ALKIS TN with text attributes (fetch_tn_open.py; ST bulk). Berlin's
# GeoJSON is in EPSG:25833 without a CRS member, so its CRS is forced.
TEXT_SOURCES = {
    "15": (["tn_st/GBIS_TN.xml"], None),
    "11": (["tn_be/page_*.json"], 25833),
    "10": (["tn_sl/page_*.gml"], None),
    "16": (["tn_th_tiles/*.gml"], None),  # bbox tiles: the WFS pages unstably
    "07": (["tn_rp/page_*.gml"], None),
    "01": (["tn_sh/*.gml"], None),
}


def tn_text(land: str) -> tuple[np.ndarray, np.ndarray]:
    pats, force_crs = TEXT_SOURCES[land]
    files = sorted(f for p in pats for f in glob.glob(str(DL / p)))
    geoms, codes = [], []
    seen: set[str] = set()  # objects repeat across pages / tile edges
    for n, f in enumerate(files, 1):
        try:
            fields = {c.lower(): c for c in pyogrio.read_info(f)["fields"]}
        except Exception as e:  # noqa: BLE001 - an empty or broken page must not stop the run
            print(f"  skip {f}: {e}", flush=True)
            continue
        na = fields.get("nutzart") or fields.get("bezeich")
        bz = fields.get("bez") or fields.get("bezfkt")
        if not na:
            print(f"  skip {f}: no nutzart field ({sorted(fields)})", flush=True)
            continue
        oid = fields.get("oid") or fields.get("uuid")
        df = pyogrio.read_dataframe(f, columns=[c for c in (na, bz, oid) if c])
        if oid:
            keep = ~df[oid].isin(seen) & ~df[oid].duplicated()
            seen.update(df[oid].dropna().tolist())
            df = df[keep]
        if not len(df):
            continue
        if force_crs:
            df = df.set_crs(force_crs, allow_override=True)
        elif df.crs is None:
            df = df.set_crs(25832)
        df = df.to_crs(4326)
        bzv = df[bz].fillna("") if bz else [""] * len(df)
        codes += [classify(a or "", b or "") for a, b in zip(df[na].fillna(""), bzv)]
        geoms.append(df.geometry.values)
        if n % 100 == 0:
            print(f"  TN {land}: {n}/{len(files)} files", flush=True)
    print(f"  TN {land}: {len(codes)} polygons from {len(files)} files", flush=True)
    return np.concatenate([np.asarray(g) for g in geoms]), np.array(codes)


READERS = {"03": tn_ni, "13": tn_mv, "02": lambda: tn_nas("02"), "14": lambda: tn_nas("14"), "06": lambda: tn_nas("06"),
           **{land: (lambda land=land: tn_text(land)) for land in TEXT_SOURCES}}

# Shared with forked workers.
_TN: np.ndarray
_CODES: np.ndarray
_TREE: shapely.STRtree


def _work(chunk: tuple[list[str], np.ndarray]) -> list[tuple[str, dict[str, float], float]]:
    ids, geoms = chunk
    pi, ti = _TREE.query(geoms, predicate="intersects")
    try:
        areas = shapely.area(shapely.intersection(geoms[pi], _TN[ti]))
    except shapely.errors.GEOSException:
        areas = np.array([_safe_area(geoms[p], _TN[t]) for p, t in zip(pi, ti)])
    by: dict[int, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for p, c, a in zip(pi, _CODES[ti], areas):
        if a > 0:
            by[p][c] += a
    total = shapely.area(geoms)
    return [(ids[p], dict(by[p]), float(total[p])) for p in by]


def _safe_area(a, b) -> float:
    try:
        return shapely.area(shapely.intersection(shapely.make_valid(a), shapely.make_valid(b)))
    except shapely.errors.GEOSException:
        return 0.0


def main() -> None:
    global _TN, _CODES, _TREE
    ap = argparse.ArgumentParser()
    ap.add_argument("--land", required=True, choices=sorted(READERS))
    ap.add_argument("--workers", type=int, default=12)
    args = ap.parse_args()

    tn, codes = READERS[args.land]()
    bad = ~shapely.is_valid(tn)
    tn[bad] = shapely.make_valid(tn[bad])
    _TN, _CODES, _TREE = tn, codes, shapely.STRtree(tn)
    print(f"{args.land}: {len(tn)} TN polygons ({int(bad.sum())} repaired)", flush=True)

    parcels = pyogrio.read_dataframe(TILES / f"parcels_attr_{args.land}.ndjson", columns=["id", "area_m2"])
    pg = parcels.geometry.values
    pbad = ~shapely.is_valid(pg)
    pg[pbad] = shapely.make_valid(pg[pbad])
    ids = parcels["id"].tolist()
    area_m2 = dict(zip(ids, parcels["area_m2"].fillna(0)))
    print(f"{args.land}: {len(ids)} parcels", flush=True)

    step = 20000
    chunks = [(ids[i:i + step], pg[i:i + step]) for i in range(0, len(ids), step)]
    out = ATTRS / f"actual_{args.land}.csv"
    ATTRS.mkdir(parents=True, exist_ok=True)
    n = 0
    with mp.get_context("fork").Pool(args.workers) as pool, out.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["id", "au", "au_pct", "au2", "park_m2"])
        for k, res in enumerate(pool.imap_unordered(_work, chunks), 1):
            for pid, by, total in res:
                covered = sum(by.values())
                denom = max(total, covered) or 1.0
                ranked = sorted(by.items(), key=lambda kv: -kv[1])
                au, a1 = ranked[0]
                au2 = ranked[1][0] if len(ranked) > 1 and ranked[1][1] / denom >= 0.2 else ""
                park = by.get("parking", 0.0) / denom * (area_m2.get(pid) or 0)
                w.writerow([pid, au, round(100 * a1 / denom), au2, round(park)])
                n += 1
            if k % 20 == 0 or k == len(chunks):
                print(f"{args.land}: {k}/{len(chunks)} chunks, {n} parcels", flush=True)
    print(f"{args.land}: wrote {out} ({n} of {len(ids)} parcels)", flush=True)


if __name__ == "__main__":
    main()
