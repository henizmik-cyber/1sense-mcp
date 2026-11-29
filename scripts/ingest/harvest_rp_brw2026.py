"""Bodenrichtwerte Rheinland-Pfalz 2026, rebuilt from the open Basisdienst.

LVermGeo RP publishes the 2026 zones as a free WMS under dl-de/by-2.0
("©GeoBasis-DE / LVermGeoRP (Jahr), dl-de/by-2-0, [Daten bearbeitet]"),
which permits derived datasets. The WMS serves zone outlines as Mapbox
Vector Tiles (feature ids, no attributes) and the attributes through
GetFeatureInfo (HTML). This joins the two:

  1. tiles   z13 vector tiles over RP -> out/rp2026/mvt/*.mvt (resumable)
  2. zones   per layer + feature id, the parts merged across tiles
  3. info    one GetFeatureInfo per zone at a point no other zone of the
             layer covers -> out/rp2026/gfi.jsonl (resumable)
  4. stacks   zones with no area of their own share an identical outline
             with others (stacked Nutzungsarten): one GetFeatureInfo per
             stack with FEATURE_COUNT=50 -> out/rp2026/gfi_stacks.jsonl
  5. ingest_brw_land.py --land 07 reads zones + info + stacks.

  python harvest_rp_brw2026.py [--rate 2.0]
"""
from __future__ import annotations

import argparse
import html
import json
import math
import pickle
import re
import time
from pathlib import Path

import requests
import shapely
from shapely.geometry import Polygon
from shapely.ops import unary_union

import mvt

URL = "https://geo5.service24.rlp.de/wms/RLP_VBORISFREE2026.fcgi"
OUT = Path(__file__).parent / "out" / "rp2026"
UA = {"User-Agent": "1sense-ingest/1.0"}
Z = 13
LAYERS = ("RLP_1", "RLP_0")
BBOX = (6.10, 48.96, 8.52, 50.95)  # Rheinland-Pfalz, WGS84
R = 20037508.342789244


def tile_range():
    n = 2 ** Z

    def xy(lon, lat):
        r = math.radians(lat)
        return (int((lon + 180) / 360 * n),
                int((1 - math.log(math.tan(r) + 1 / math.cos(r)) / math.pi) / 2 * n))

    x0, y0 = xy(BBOX[0], BBOX[3])
    x1, y1 = xy(BBOX[2], BBOX[1])
    return [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]


def get(params: dict, binary=False):
    for attempt in range(6):
        try:
            r = requests.get(URL, params=params, headers=UA, timeout=(20, 120))
            if r.status_code == 200:
                return r.content if binary else r.content.decode("utf-8", "replace")
        except requests.RequestException:
            pass
        time.sleep(min(120, 5 * 2 ** attempt))
    raise RuntimeError(f"request failed: {params.get('REQUEST')} {params.get('BBOX')}")


class Pacer:
    def __init__(self, rate: float):
        self.interval, self.t = 1.0 / rate, 0.0

    def wait(self):
        d = self.t + self.interval - time.time()
        if d > 0:
            time.sleep(d)
        self.t = time.time()


def stage_tiles(pace: Pacer) -> None:
    d = OUT / "mvt"
    d.mkdir(parents=True, exist_ok=True)
    tiles = tile_range()
    todo = [(x, y) for x, y in tiles if not (d / f"{x}_{y}.mvt").exists()]
    print(f"tiles: {len(tiles)} total, {len(todo)} to fetch", flush=True)
    s = 2 * R / 2 ** Z
    for i, (x, y) in enumerate(todo, 1):
        pace.wait()
        b = (-R + x * s, R - (y + 1) * s, -R + (x + 1) * s, R - y * s)
        data = get(dict(SERVICE="WMS", VERSION="1.3.0", REQUEST="GetMap", LAYERS=",".join(LAYERS),
                        STYLES="", CRS="EPSG:3857", BBOX=",".join(map(str, b)), WIDTH=4096,
                        HEIGHT=4096, FORMAT="application/vnd.mapbox-vector-tile"), binary=True)
        (d / f"{x}_{y}.mvt").write_bytes(data)
        if i % 250 == 0:
            print(f"  tiles {i}/{len(todo)}", flush=True)


def stage_zones() -> dict:
    """{(layer, fid): shapely geometry (WGS84)} merged across tiles."""
    cache = OUT / "zones.pkl"
    if cache.exists():
        return pickle.loads(cache.read_bytes())
    parts: dict[tuple, list] = {}
    for f in sorted((OUT / "mvt").glob("*.mvt")):
        x, y = map(int, f.stem.split("_"))
        for layer, feats in mvt.decode(f.read_bytes(), Z, x, y).items():
            if layer not in LAYERS:
                continue
            for fid, polys in feats:
                for p in polys:
                    try:
                        g = Polygon(p[0], p[1:]).buffer(0)
                    except ValueError:
                        continue
                    if not g.is_empty:
                        parts.setdefault((layer, fid), []).append(g)
    # Parts overlap by the tile buffer: a tiny buffer closes edge seams.
    zones = {k: unary_union([g.buffer(1e-7) for g in v]).buffer(-1e-7) for k, v in parts.items()}
    cache.write_bytes(pickle.dumps(zones))
    print(f"zones: {len(zones)}", flush=True)
    return zones


ROW = re.compile(r"<td>([^<]*)</td>\s*<td>(?:<b>)?([^<]*)", re.S)


def parse_html(text: str) -> list[dict]:
    tables = text.split("Die beschreibenden Merkmale")[1:]
    return [{html.unescape(a).strip(): html.unescape(b).strip() for a, b in ROW.findall(t)}
            for t in tables]


def stage_info(zones: dict, pace: Pacer) -> None:
    out_path = OUT / "gfi.jsonl"
    done = set()
    if out_path.exists():
        done = {(r["layer"], r["fid"]) for r in map(json.loads, out_path.open(encoding="utf-8"))}
    keys = [k for k in zones if k not in done]
    print(f"info: {len(zones)} zones, {len(done)} cached, {len(keys)} to query", flush=True)
    by_layer: dict[str, list] = {}
    for k, g in zones.items():
        by_layer.setdefault(k[0], []).append((k, g))
    trees = {l: (shapely.STRtree([g for _, g in v]), v) for l, v in by_layer.items()}
    with out_path.open("a", encoding="utf-8") as out:
        for i, key in enumerate(keys, 1):
            layer, fid = key
            g = zones[key]
            tree, items = trees[layer]
            others = [items[j][1] for j in tree.query(g, predicate="intersects") if items[j][0] != key]
            free = g.difference(unary_union(others)) if others else g
            target = free if not free.is_empty and free.area > 1e-12 else g
            pt = target.representative_point()
            x = pt.x * R / 180
            y = math.log(math.tan((90 + pt.y) * math.pi / 360)) * R / math.pi
            pace.wait()
            text = get(dict(SERVICE="WMS", VERSION="1.3.0", REQUEST="GetFeatureInfo", LAYERS=layer,
                            QUERY_LAYERS=layer, STYLES="", CRS="EPSG:3857",
                            BBOX=f"{x - 2},{y - 2},{x + 2},{y + 2}", WIDTH=5, HEIGHT=5, I=2, J=2,
                            FORMAT="image/png", INFO_FORMAT="text/html", FEATURE_COUNT=1))
            out.write(json.dumps({"layer": layer, "fid": fid, "exclusive": target is free,
                                  "info": parse_html(text)}, ensure_ascii=False) + "\n")
            if i % 500 == 0:
                out.flush()
                print(f"  info {i}/{len(keys)}", flush=True)


def stacks(zones: dict) -> list[tuple[str, list[int]]]:
    """Zones sharing one outline (stacked Nutzungsarten, e.g. Acker /
    Grünland / Wald on the same area): groups of identical geometry per
    layer, found through the zones that have no area of their own."""
    nonex = [(r["layer"], r["fid"]) for r in map(json.loads, (OUT / "gfi.jsonl").open(encoding="utf-8"))
             if not r.get("exclusive")]
    by_layer: dict[str, list] = {}
    for k, g in zones.items():
        by_layer.setdefault(k[0], []).append((k, g))
    trees = {l: (shapely.STRtree([g for _, g in v]), v) for l, v in by_layer.items()}
    seen, groups = set(), []
    for key in nonex:
        if key in seen:
            continue
        g = zones[key]
        tree, items = trees[key[0]]
        same = [k for j in tree.query(g, predicate="intersects")
                for k, o in [items[j]]
                if abs(o.area - g.area) <= 0.02 * g.area and g.symmetric_difference(o).area <= 0.02 * g.area]
        seen.update(same)
        groups.append((key[0], sorted(k[1] for k in same)))
    return groups


def stage_stacks(zones: dict, pace: Pacer) -> None:
    """One GetFeatureInfo per stack with FEATURE_COUNT=50: every zone of the
    stack answers at the shared point -> out/rp2026/gfi_stacks.jsonl."""
    out_path = OUT / "gfi_stacks.jsonl"
    done = set()
    if out_path.exists():
        done = {(r["layer"], tuple(r["fids"])) for r in map(json.loads, out_path.open(encoding="utf-8"))}
    groups = [(l, f) for l, f in stacks(zones) if (l, tuple(f)) not in done]
    print(f"stacks: {len(groups)} to query ({len(done)} cached)", flush=True)
    with out_path.open("a", encoding="utf-8") as out:
        for i, (layer, fids) in enumerate(groups, 1):
            pt = zones[(layer, fids[0])].representative_point()
            x = pt.x * R / 180
            y = math.log(math.tan((90 + pt.y) * math.pi / 360)) * R / math.pi
            pace.wait()
            text = get(dict(SERVICE="WMS", VERSION="1.3.0", REQUEST="GetFeatureInfo", LAYERS=layer,
                            QUERY_LAYERS=layer, STYLES="", CRS="EPSG:3857",
                            BBOX=f"{x - 2},{y - 2},{x + 2},{y + 2}", WIDTH=5, HEIGHT=5, I=2, J=2,
                            FORMAT="image/png", INFO_FORMAT="text/html", FEATURE_COUNT=50))
            out.write(json.dumps({"layer": layer, "fids": fids, "info": parse_html(text)},
                                 ensure_ascii=False) + "\n")
            if i % 500 == 0:
                out.flush()
                print(f"  stacks {i}/{len(groups)}", flush=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--rate", type=float, default=2.0)
    a = ap.parse_args()
    pace = Pacer(a.rate)
    stage_tiles(pace)
    zones = stage_zones()
    stage_info(zones, pace)
    stage_stacks(zones, pace)
    print("done", flush=True)


if __name__ == "__main__":
    main()
