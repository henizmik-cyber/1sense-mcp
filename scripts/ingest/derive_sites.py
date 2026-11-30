"""Site assembly: touching parcels with the same actual-use family form a site.

Input: our parcel polygons (out/tiles/parcels_attr_NN.ndjson) and the actual
use per parcel (out/attrs/actual_NN.csv from derive_actual_use*.py).

Output:
  out/attrs/sites_NN.csv        site_id, family, n, area_m2, lat, lng, parcel_ids (space-separated)
  out/attrs/site_of_NN.csv      id, site, sn, sa   (parcel -> its site, parcel count, site m²)
  out/tiles/sites_NN.ndjson     one polygon per site (for the map tiles)

Touching means sharing a border (within 10 cm), not one corner point. A site
is only a physical grouping: adjacent parcels usually have different owners;
nothing here says that a site can be bought or developed as one.

  python derive_sites.py --land 04
"""
from __future__ import annotations

import argparse
import csv
import json
import multiprocessing as mp
from collections import defaultdict
from pathlib import Path

import numpy as np
import pyogrio
import shapely

HERE = Path(__file__).parent
ATTRS = HERE / "out" / "attrs"
TILES = HERE / "out" / "tiles"

FAMILY = {
    "residential": "residential",
    "mixed": "mixed",
    "retail_services": "commercial", "industrial": "commercial", "commercial": "commercial",
    "storage": "commercial", "utility": "commercial",
    "parking": "parking",
    "public": "public",
    "arable": "agriculture", "grassland": "agriculture", "agriculture": "agriculture",
    "farmstead": "agriculture",
}
NEAR_DEG = 1e-6           # ~0.1 m: border gaps from coordinate rounding
MIN_SHARED_DEG = 2e-5     # ~1.5 m of shared border; a corner touch is not adjacency
MAX_SITE_PARCELS = 400    # larger groups are whole landscapes, not sites

_G: np.ndarray
_FAM: np.ndarray
_TREE: shapely.STRtree


def _edges(rng: tuple[int, int]) -> list[tuple[int, int]]:
    lo, hi = rng
    idx = np.arange(lo, hi)
    idx = idx[_FAM[idx] != ""]
    if not len(idx):
        return []
    src, dst = _TREE.query(_G[idx], predicate="dwithin", distance=NEAR_DEG)
    src = idx[src]
    keep = (dst > src) & (_FAM[dst] == _FAM[src])
    src, dst = src[keep], dst[keep]
    if not len(src):
        return []
    shared = shapely.length(shapely.intersection(
        shapely.buffer(shapely.boundary(_G[src]), NEAR_DEG, quad_segs=1), shapely.boundary(_G[dst])))
    ok = shared >= MIN_SHARED_DEG
    return list(zip(src[ok].tolist(), dst[ok].tolist()))


def main() -> None:
    global _G, _FAM, _TREE
    ap = argparse.ArgumentParser()
    ap.add_argument("--land", required=True)
    ap.add_argument("--workers", type=int, default=12)
    a = ap.parse_args()

    use = {r["id"]: r["au"] for r in csv.DictReader(open(ATTRS / f"actual_{a.land}.csv", encoding="utf-8"))}
    df = pyogrio.read_dataframe(TILES / f"parcels_attr_{a.land}.ndjson", columns=["id", "area_m2"])
    g = df.geometry.values
    bad = ~shapely.is_valid(g)
    g[bad] = shapely.make_valid(g[bad])
    ids = df["id"].tolist()
    area = df["area_m2"].fillna(0).to_numpy()
    _G, _FAM = g, np.array([FAMILY.get(use.get(i, ""), "") for i in ids])
    _TREE = shapely.STRtree(g)
    print(f"{a.land}: {len(ids)} parcels, {int((_FAM != '').sum())} in a site family", flush=True)

    parent = list(range(len(ids)))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    step = 20000
    ranges = [(i, min(i + step, len(ids))) for i in range(0, len(ids), step)]
    n_edges = 0
    with mp.get_context("fork").Pool(a.workers) as pool:
        for k, edges in enumerate(pool.imap_unordered(_edges, ranges), 1):
            for s, d in edges:
                rs, rd = find(s), find(d)
                if rs != rd:
                    parent[max(rs, rd)] = min(rs, rd)
            n_edges += len(edges)
            if k % 50 == 0 or k == len(ranges):
                print(f"{a.land}: {k}/{len(ranges)} chunks, {n_edges} borders", flush=True)

    groups: dict[int, list[int]] = defaultdict(list)
    for i in range(len(ids)):
        if _FAM[i]:
            groups[find(i)].append(i)
    sites = [m for m in groups.values() if 2 <= len(m) <= MAX_SITE_PARCELS]
    sites.sort(key=lambda m: ids[m[0]])
    print(f"{a.land}: {len(sites)} sites (of {len(groups)} groups)", flush=True)

    with open(ATTRS / f"sites_{a.land}.csv", "w", newline="", encoding="utf-8") as fs, \
         open(ATTRS / f"site_of_{a.land}.csv", "w", newline="", encoding="utf-8") as fp, \
         open(TILES / f"sites_{a.land}.ndjson", "w", encoding="utf-8") as fg:
        ws, wp = csv.writer(fs), csv.writer(fp)
        ws.writerow(["site_id", "family", "n", "area_m2", "lat", "lng", "parcel_ids"])
        wp.writerow(["id", "site", "sn", "sa"])
        for k, m in enumerate(sites, 1):
            sid = f"S{a.land}{k:07d}"
            fam = _FAM[m[0]]
            sa = int(round(float(area[m].sum())))
            poly = shapely.union_all(shapely.buffer(g[m], NEAR_DEG, quad_segs=1))
            poly = shapely.simplify(poly, NEAR_DEG)
            c = shapely.point_on_surface(poly)
            ws.writerow([sid, fam, len(m), sa, round(c.y, 6), round(c.x, 6), " ".join(ids[i] for i in m)])
            for i in m:
                wp.writerow([ids[i], sid, len(m), sa])
            fg.write(json.dumps({"type": "Feature",
                                 "properties": {"site": sid, "fam": fam, "n": len(m), "sa": sa},
                                 "geometry": json.loads(shapely.to_geojson(shapely.set_precision(poly, 1e-7)))},
                                separators=(",", ":")) + "\n")
    print(f"{a.land}: wrote sites_{a.land}.csv, site_of_{a.land}.csv, sites_{a.land}.ndjson", flush=True)


if __name__ == "__main__":
    main()
