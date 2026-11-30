"""Download open ALKIS actual-use (TN) data for the Länder whose parcel
downloads carry none. All sources are open (licences below), need no account
or key, and are fetched sequentially with a pause between requests.

  BE  gdi.berlin.de WFS alkis:tatsaechlichenutzungflaechen      dl-de/zero-2.0
  SL  geoportal.saarland.de WFS 414 Nutzung                       dl-de/by-2.0, © GeoBasis DE/LVGL-SL
  TH  geoproxy.geoportal-th.de adv_alkis_wfs ave:Nutzung          CC BY 4.0, © GDI-Th
  RP  geoportal.rlp.de WFS 519 ave:Nutzung                        dl-de/by-2.0, © GeoBasis-DE / LVermGeoRP
  SH  dienste.gdi-sh.de ALKIS vereinfacht, per Gemeinde           CC BY 4.0, © GeoBasis-DE/LVermGeo SH
  ST  bulk GBIS_TN.zip (downloaded separately, see docs/refresh.md) dl-de/by-2.0, © GeoBasis-DE / LVermGeo ST

Pages land in downloads/tn_<land>/ and are skipped when already present, so
an interrupted run resumes.

  python fetch_tn_open.py be sl th rp sh
"""
from __future__ import annotations

import re
import sys
import time
import urllib.request
from pathlib import Path

DL = Path(__file__).parent / "downloads"
UA = "1sense-ingest/1.0 (open-data import)"
PAUSE_S = 1.0

PAGED = {
    "be": ("https://gdi.berlin.de/services/wfs/alkis?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature"
           "&TYPENAMES=alkis:tatsaechlichenutzungflaechen&OUTPUTFORMAT=application/json&SORTBY=objectid", 20000, "json"),
    "sl": ("https://geoportal.saarland.de/registry/wfs/414?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature"
           "&TYPENAMES=ALKIS_ALKIS_WFS_ohne_Eig:Nutzung", 10000, "gml"),
    "th": ("https://www.geoproxy.geoportal-th.de/geoproxy/services/adv_alkis_wfs?SERVICE=WFS&VERSION=2.0.0"
           "&REQUEST=GetFeature&TYPENAMES=ave:Nutzung", 25000, "gml"),
    "rp": ("https://www.geoportal.rlp.de/registry/wfs/519?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature"
           "&TYPENAMES=ave:Nutzung", 25000, "gml"),
}


def get(url: str, timeout: int = 600) -> bytes:
    for attempt in range(4):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if attempt == 3:
                raise
            print(f"  retry after {e}", flush=True)
            time.sleep(10 * (attempt + 1))
    raise RuntimeError("unreachable")


def returned(body: bytes, fmt: str) -> int:
    if fmt == "json":
        return body.count(b'"type":"Feature"')
    m = re.search(rb'numberReturned="(\d+)"', body[:5000])
    return int(m.group(1)) if m else body.count(b"<wfs:member")


def fetch_paged(land: str) -> None:
    base, count, fmt = PAGED[land]
    out = DL / f"tn_{land}"
    out.mkdir(parents=True, exist_ok=True)
    start, page = 0, 0
    while True:
        dst = out / f"page_{page:05d}.{fmt}"
        if dst.exists() and dst.stat().st_size > 0:
            n = returned(dst.read_bytes(), fmt)
        else:
            body = get(f"{base}&COUNT={count}&STARTINDEX={start}")
            n = returned(body, fmt)
            if n == 0:
                break
            dst.write_bytes(body)
            time.sleep(PAUSE_S)
        print(f"{land}: page {page} start {start}: {n}", flush=True)
        if n < count:
            break
        start += count
        page += 1


SH_WFS = ("https://dienste.gdi-sh.de/WFS_SH_ALKIS_vereinf_OpenGBD?Request=GetFeature&Service=WFS"
          "&Version=2.0.0&StoredQuery_ID=GetNutzungFromGem{ags}")


def fetch_sh() -> None:
    """One stored query per Gemeinde (the keys of the parcel download in downloads/sh)."""
    out = DL / "tn_sh"
    out.mkdir(parents=True, exist_ok=True)
    keys = sorted(p.stem for p in (DL / "sh").glob("*.gml") if re.fullmatch(r"\d{8}", p.stem))
    for i, ags in enumerate(keys, 1):
        dst = out / f"{ags}.gml"
        if dst.exists() and dst.stat().st_size > 0:
            continue
        dst.write_bytes(get(SH_WFS.format(ags=ags)))
        time.sleep(PAUSE_S)
        if i % 50 == 0:
            print(f"sh: {i}/{len(keys)}", flush=True)
    print(f"sh: done, {len(keys)} Gemeinden", flush=True)


TH_TILE = ("https://www.geoproxy.geoportal-th.de/geoproxy/services/adv_alkis_wfs?SERVICE=WFS&VERSION=2.0.0"
           "&REQUEST=GetFeature&TYPENAMES=ave:Nutzung&COUNT=25000"
           "&BBOX={x0},{y0},{x1},{y1},urn:ogc:def:crs:EPSG::25832")


def fetch_th_tiles(size: int = 10_000) -> None:
    """Thüringen's WFS pages unstably (repeats and gaps); bounding-box tiles
    under the page limit are deterministic. Tiles overlap features at their
    edges, so readers deduplicate by oid. A full tile is split in four."""
    out = DL / "tn_th_tiles"
    out.mkdir(parents=True, exist_ok=True)
    todo = [(x, y, size) for x in range(550_000, 780_000, size) for y in range(5_550_000, 5_740_000, size)]
    done = 0
    while todo:
        x, y, sz = todo.pop()
        dst = out / f"t_{x}_{y}_{sz}.gml"
        if dst.exists() and dst.stat().st_size > 0:
            n = returned(dst.read_bytes(), "gml")
        else:
            body = get(TH_TILE.format(x0=x, y0=y, x1=x + sz, y1=y + sz))
            n = returned(body, "gml")
            dst.write_bytes(body)
            time.sleep(PAUSE_S)
        if n >= 25_000 and sz > 1000:
            dst.unlink()
            h = sz // 2
            todo += [(x, y, h), (x + h, y, h), (x, y + h, h), (x + h, y + h, h)]
        done += 1
        if done % 25 == 0:
            print(f"th tiles: {done} done, {len(todo)} left", flush=True)
    print("th tiles: done", flush=True)


def main() -> None:
    for land in sys.argv[1:]:
        if land == "sh":
            fetch_sh()
        elif land == "th_tiles":
            fetch_th_tiles()
        else:
            fetch_paged(land)


if __name__ == "__main__":
    main()
