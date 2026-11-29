"""Bodenrichtwerte Hessen, Stichtag 2026, rebuilt from open services.

Hessen publishes 2026 values only through the BORIS map service (WMS
GetFeatureInfo); zone polygons are open as data up to Stichtag 2024. Both are
dl-de/zero-2.0 ("Jede Nutzung … ist ohne Einschränkung oder Bedingung
erlaubt"). For every 2024 zone polygon this asks the 2026 service at a point
inside it; the answers are cached in out/he2026/gfi.jsonl (resumable).
ingest_brw_land.py --land 06 then uses the 2026 value wherever the 2026 zone
has the same number and extent, and keeps the 2024 value elsewhere.

  python harvest_he_brw2026.py [--rate 2.0]
"""
from __future__ import annotations

import argparse
import csv
import glob
import hashlib
import io
import json
import re
import sys
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
from shapely import wkt

URL = "https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-maps.ows"
CACHE = Path(__file__).parent / "out" / "he2026" / "gfi.jsonl"
UA = {"User-Agent": "1sense-ingest/1.0"}
csv.field_size_limit(sys.maxsize)

FEATURE = re.compile(r"<hboris_feature_feature>(.*?)</hboris_feature_feature>", re.S)
FIELD = re.compile(r"<(\w+)>([^<]*)</\1>")
BOX = re.compile(r"<gml:coordinates>([^<]+)</gml:coordinates>")


def zones_2024():
    """(geometry hash, interior point x/y in EPSG:25832) per 2024 zone polygon."""
    seen = {}
    for z in sorted(glob.glob("downloads/brw_he/page_*.zip")):
        with zipfile.ZipFile(z) as zf:
            for n in zf.namelist():
                if not n.lower().endswith(".csv"):
                    continue
                with zf.open(n) as fh:
                    for r in csv.reader(io.TextIOWrapper(fh, "latin-1"), delimiter="|",
                                        quoting=csv.QUOTE_NONE):
                        text = next((v for v in r if v and v.lstrip().upper()
                                     .startswith(("POLYGON", "MULTIPOLYGON"))), None)
                        if not text:
                            continue
                        h = hashlib.sha1(text.encode()).hexdigest()[:16]
                        if h not in seen:
                            p = wkt.loads(text).representative_point()
                            seen[h] = (p.x, p.y)
    return seen


def parse(text: str) -> list[dict]:
    feats = []
    for m in FEATURE.finditer(text):
        body = m.group(1)
        f = {k: v.strip() for k, v in FIELD.findall(body)}
        b = BOX.search(body)
        if b:
            (x1, y1), (x2, y2) = [tuple(map(float, c.split(","))) for c in b.group(1).split()]
            f["bbox"] = [x1, y1, x2, y2]
        feats.append(f)
    return feats


def gfi(x: float, y: float) -> list[dict]:
    params = {
        "SERVICE": "WMS", "VERSION": "1.3.0", "REQUEST": "GetFeatureInfo",
        "LAYERS": "hboris_feature", "QUERY_LAYERS": "hboris_feature", "STYLES": "",
        "CRS": "EPSG:25832", "BBOX": f"{x - 5},{y - 5},{x + 5},{y + 5}",
        "WIDTH": 11, "HEIGHT": 11, "I": 5, "J": 5, "FORMAT": "image/png",
        "INFO_FORMAT": "application/vnd.ogc.gml", "FEATURE_COUNT": 20,
    }
    for attempt in range(6):
        try:
            r = requests.get(URL, params=params, headers=UA, timeout=(20, 60))
            if r.status_code == 200:
                return parse(r.text)
        except requests.RequestException:
            pass
        time.sleep(min(120, 5 * 2 ** attempt))
    raise RuntimeError(f"GetFeatureInfo failed at {x},{y}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--rate", type=float, default=2.0, help="requests per second")
    a = ap.parse_args()
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    done = set()
    if CACHE.exists():
        done = {json.loads(l)["h"] for l in CACHE.open(encoding="utf-8")}
    zones = zones_2024()
    todo = [(h, xy) for h, xy in zones.items() if h not in done]
    print(f"{len(zones)} zone polygons, {len(done)} cached, {len(todo)} to query", flush=True)
    interval = 1.0 / a.rate
    with CACHE.open("a", encoding="utf-8") as out, ThreadPoolExecutor(max_workers=2) as pool:
        t_next = time.time()
        futs = []
        for h, (x, y) in todo:
            wait = t_next - time.time()
            if wait > 0:
                time.sleep(wait)
            t_next = max(t_next + interval, time.time())
            futs.append((h, pool.submit(gfi, x, y)))
            # Write finished answers in order, keeping memory flat.
            while futs and futs[0][1].done():
                fh, f = futs.pop(0)
                out.write(json.dumps({"h": fh, "f": f.result()}, ensure_ascii=False) + "\n")
            if len(done) % 1000 == 0:
                out.flush()
            done.add(h)
            if len(done) % 2000 == 0:
                print(f"  {len(done)}/{len(zones)}", flush=True)
        for fh, f in futs:
            out.write(json.dumps({"h": fh, "f": f.result()}, ensure_ascii=False) + "\n")
    print("done", flush=True)


if __name__ == "__main__":
    main()
