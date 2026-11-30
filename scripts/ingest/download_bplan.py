#!/usr/bin/env python3
"""Download Bauleitplan sources into downloads/bplan_<land>/.

Generic WFS 2.0 pager (startIndex/count) for the Länder services plus
special-case downloads. Sources + licenses: docs/zoning-inventory.md.

Usage:  python3 download_bplan.py --land 11
        python3 download_bplan.py --land 11 --resume
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

UA = "1sense-ingest/1.0 (open-data harvest; contact via 1sensedata.com)"


def fetch(url: str, timeout: int = 180, retries: int = 5) -> bytes:
    last = None
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as e:  # noqa: BLE001 — retry any transport error
            last = e
            time.sleep(attempt * 10)
    raise SystemExit(f"FAILED after {retries} attempts: {url}\n  {last}")


def wfs_page_url(base: str, typename: str, start: int, count: int,
                 output: str | None, srs: str | None, version: str = "2.0.0") -> str:
    params = {
        "service": "WFS", "version": version, "request": "GetFeature",
        "typenames": typename, "startIndex": str(start), "count": str(count),
    }
    if output:
        params["outputFormat"] = output
    if srs:
        params["srsName"] = srs
    return base + ("&" if "?" in base else "?") + urllib.parse.urlencode(params)


def page_wfs(out_dir: Path, name: str, base: str, typename: str, *,
             count: int = 1000, output: str | None = None, srs: str | None = None,
             resume: bool = False, version: str = "2.0.0") -> None:
    """Pages a WFS into <out_dir>/<name>_page_NNNN.(json|gml). Stops when a
    page returns fewer features than requested (JSON) or is empty (GML)."""
    out_dir.mkdir(parents=True, exist_ok=True)
    page = 0
    while True:
        path = out_dir / f"{name}_page_{page:04d}.{'json' if output and 'json' in output else 'gml'}"
        if resume and path.exists() and path.stat().st_size > 0:
            page += 1
            continue
        url = wfs_page_url(base, typename, page * count, count, output, srs, version)
        data = fetch(url)
        n = None
        if output and "json" in output:
            doc = json.loads(data)
            feats = doc.get("features", [])
            n = len(feats)
            if n == 0:
                print(f"  {name}: done at page {page} (empty)")
                return
        else:
            if b"member" not in data and b"featureMember" not in data:
                print(f"  {name}: done at page {page} (no members)")
                return
        path.write_bytes(data)
        print(f"  {name} page {page}: {len(data)/1e6:.1f} MB"
              + (f", {n} features" if n is not None else ""))
        if n is not None and n < count:
            return
        page += 1
        time.sleep(1)


# ---------- per-Land download steps (filled from the live inventory) ----------

def dl_be(out: Path, resume: bool) -> None:
    """Berlin: deegree WFS, dl-de/zero-2.0. Festgesetzt + im Verfahren +
    außer Kraft (kept with their Rechtsstand so nothing is misrepresented)."""
    base = "https://gdi.berlin.de/services/wfs/bplan"
    for t in ("bplan:b_bp_fs", "bplan:a_bp_iv", "bplan:c_bp_ak"):
        page_wfs(out, t.split(":")[1], base, t, count=1000,
                 output="application/json", srs="EPSG:4326", resume=resume)


def dl_bb(out: Path, resume: bool) -> None:
    """Brandenburg (+ Berlin rows, filtered at ingest): PLIS GeoServer,
    dl-de/by-2.0, GL Berlin-Brandenburg."""
    base = ("https://plis-bb.de/plisproject/inspire/index.php/geoserver/"
            "bebauungsplaene_rechtswirksam_wfs/wfs")
    page_wfs(out, "bp_flaechen", base, "bp_rechtswirksam_flaechen", count=1000,
             output="application/json", srs="EPSG:4326", resume=resume)


def dl_mv(out: Path, resume: bool) -> None:
    """Mecklenburg-Vorpommern: MapServer WFS, dl-de/by-2.0."""
    base = "https://www.geodaten-mv.de/dienste/bauleitplan_wfs"
    for t, n in (("sm:B_Plan_wfs", "b_plan"), ("sm:SO_Plan_wfs", "so_plan")):
        page_wfs(out, n, base, t, count=500,
                 output="application/json; subtype=geojson", srs="EPSG:4326",
                 resume=resume)


def dl_nrw(out: Path, resume: bool) -> None:
    """NRW: nightly statewide GeoPackage (dl-de/by-2.0, open.nrw) — all
    municipal Bauleitpläne as outlines + plan/scan links."""
    out.mkdir(parents=True, exist_ok=True)
    path = out / "bplan_EPSG25832_GeoPackage.zip"
    if resume and path.exists() and path.stat().st_size > 100_000_000:
        print("  NRW GeoPackage already present")
        return
    url = ("https://www.opengeodata.nrw.de/produkte/infrastruktur_bauen_wohnen/"
           "bauleitplanung/bplan_EPSG25832_GeoPackage.zip")
    path.write_bytes(fetch(url, timeout=900))
    print(f"  NRW GeoPackage: {path.stat().st_size/1e6:.0f} MB")


def dl_th(out: Path, resume: bool) -> None:
    """Thüringen: statewide bulk XPlanGML 6.1 (CC BY 4.0, © GDI-Th) — BP_Plan/
    FP_Plan outlines with document links."""
    out.mkdir(parents=True, exist_ok=True)
    path = out / "Bauleitplanung_XPlanung.gml"
    if resume and path.exists() and path.stat().st_size > 10_000_000:
        print("  TH bulk GML already present")
        return
    url = ("https://www.geoproxy.geoportal-th.de/download-service/opendata/giz/"
           "Bauleitplanung_XPlanung.gml")
    path.write_bytes(fetch(url, timeout=600))
    print(f"  TH bulk GML: {path.stat().st_size/1e6:.0f} MB")


def dl_xplansyn(base: str):
    """Shared downloader for the xPlanBox XPlanSynWFS instances (HH, SH, HB,
    ST): BP_Plan, BP_Bereich (plan join) and BP_BaugebietsTeilFlaeche as GML."""
    def dl(out: Path, resume: bool) -> None:
        page_wfs(out, "bp_plan", base, "xplan:BP_Plan", count=200, resume=resume)
        page_wfs(out, "bp_bereich", base, "xplan:BP_Bereich", count=500, resume=resume)
        page_wfs(out, "bp_baugebiet", base, "xplan:BP_BaugebietsTeilFlaeche",
                 count=500, resume=resume)
    return dl


# Sachsen-Anhalt: dl-de/zero-2.0; HH: dl-de/by-2.0; SH: dl-de/by-2.0; HB: CC-BY.
dl_st = dl_xplansyn("https://xplan2.geodatenportal.sachsen-anhalt.de/xplansyn-wfs/services/xplansynwfs")
_dl_hh_wfs = dl_xplansyn("https://hh.xplan.diplanung.de/xplansyn-wfs/services/xplansynwfs")

def dl_hh(out: Path, resume: bool) -> None:
    """Hamburg: XPlanSynWFS (dl-de/by-2.0) for plans + Festsetzungen, plus the
    city's outline dataset (OGC API 'bplaene', same license), whose
    `planrecht` field is the published PDF URL of each plan — the XPlanSyn
    carries no document links. Joined on plan name at ingest."""
    _dl_hh_wfs(out, resume)
    path = out / "bplaene_links.json"
    if resume and path.exists():
        print("  HH plan links present")
        return
    url = ("https://api.hamburg.de/datasets/v1/bplaene/collections/"
           "hh_hh_festgestellt/items?f=json&limit=1000")
    links: dict[str, str] = {}
    while url:
        doc = json.loads(fetch(url))
        for f in doc.get("features", []):
            p = f.get("properties") or {}
            if p.get("geltendes_planrecht") and p.get("planrecht"):
                links[p["geltendes_planrecht"]] = p["planrecht"]
        url = next((l["href"] for l in doc.get("links", []) if l.get("rel") == "next"), None)
        time.sleep(1)
    path.write_text(json.dumps(links, ensure_ascii=False))
    print(f"  HH plan links: {len(links)}")
dl_sh = dl_xplansyn("https://sh.xplanungsplattform.de/xplansyn-wfs/services/xplansynwfs")
dl_hb = dl_xplansyn("https://hb.xplanungsplattform.de/xplansyn-wfs/services/xplansynwfs")


def dl_sn(out: Path, resume: bool) -> None:
    """Sachsen: RAPIS ArcGIS REST (dl-de/by-2.0, 'RAPIS Sachsen') — B-Plan
    Geltungsbereiche in Kraft. No WFS exists; REST query is the open channel."""
    out.mkdir(parents=True, exist_ok=True)
    base = ("https://rapis.ipm-gis.de/arcgis/rest/services/WMS_BPLAN/MapServer/"
            "3/query")
    page = 0
    count = 1000
    while True:
        path = out / f"bplan_page_{page:04d}.json"
        if resume and path.exists() and path.stat().st_size > 0:
            page += 1
            continue
        params = urllib.parse.urlencode({
            "where": "1=1", "outFields": "*", "f": "geojson",
            "outSR": "4326", "resultOffset": str(page * count),
            "resultRecordCount": str(count),
        })
        data = fetch(f"{base}?{params}")
        doc = json.loads(data)
        feats = doc.get("features", [])
        if not feats:
            print(f"  SN: done at page {page} (empty)")
            return
        path.write_bytes(data)
        print(f"  SN page {page}: {len(data)/1e6:.1f} MB, {len(feats)} features")
        if len(feats) < count:
            return
        page += 1
        time.sleep(1)


def dl_bw(out: Path, resume: bool) -> None:
    """Baden-Württemberg: statewide XPlanung WFS (hale connect), dl-de/by-2.0,
    © Geoportal Raumordnung BW. BP_Plan outlines only (XPlanGML 6.0)."""
    base = ("https://www.geoportal-raumordnung-bw.de/ows/services/"
            "org.1.e1abbdc5-f886-406b-b3f7-64fe9152d024_wfs")
    page_wfs(out, "bp_plan", base, "xplan:BP_Plan", count=500, resume=resume,
             srs="EPSG:4326")


def dl_rp(out: Path, resume: bool) -> None:
    """Rheinland-Pfalz: 'Metadaten Bebauungspläne RP' MapServer WFS
    (dl-de/by-2.0, Zentrale Stelle GDI-RP) — outlines + ISO metadata link."""
    base = ("https://www.geoportal.rlp.de/cgi-bin/mapserv?"
            "map=/data/mapbender/tools/wms_extent/metadata_bplan.map")
    page_wfs(out, "bplan", base, "gdi-rp:bplan_polygon", count=1000,
             output="application/json; subtype=geojson", srs="EPSG:4326",
             resume=resume)


DIPLAN = "https://portal.diplanung.de/backend/api/plans/"
# Plan fields kept from DiPlanPortal details. Everything else — above all the
# `contact` block (phone, e-mail, address) — is dropped before writing to
# disk: no personal data is ever stored.
DIPLAN_KEEP = ("id", "title", "description", "planState", "planType",
               "procedureState", "procedurePeriod", "maintainerNames",
               "spatial", "documents")


def diplan_list(bbox: list[float], size: int) -> dict:
    params = [("filter[federalState]", "BY"), ("page[size]", str(size)),
              ("page[number]", "1")] + [("filter[bbox]", str(v)) for v in bbox]
    return json.loads(fetch(DIPLAN + "?" + urllib.parse.urlencode(params), timeout=300))


def dl_by(out: Path, resume: bool) -> None:
    """Bayern via DiPlanPortal (national DiPlanung portal; license assumed for
    this internal build — it states none). The listing pages at most 10,000
    results, so Bavaria is split into bbox tiles (quadtree) below that; plans
    intersecting several tiles are deduplicated by id. Then one detail call
    per plan for the Geltungsbereich."""
    from concurrent.futures import ThreadPoolExecutor

    out.mkdir(parents=True, exist_ok=True)
    ids_path = out / "diplan_ids.json"
    if resume and ids_path.exists():
        ids = json.load(open(ids_path))
    else:
        ids: dict[str, None] = {}
        stack = [[8.95, 47.25, 13.86, 50.58]]
        while stack:
            bb = stack.pop()
            n = diplan_list(bb, 1).get("meta", {}).get("count", 0)
            if n == 0:
                continue
            if n > 9_500:
                mx, my = (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2
                stack += [[bb[0], bb[1], mx, my], [mx, bb[1], bb[2], my],
                          [bb[0], my, mx, bb[3]], [mx, my, bb[2], bb[3]]]
                continue
            for item in diplan_list(bb, 10_000).get("data", []):
                ids[item["id"]] = None
            print(f"  BY tile {[round(v, 2) for v in bb]}: {n} plans, {len(ids)} unique so far")
            time.sleep(1)
        ids = sorted(ids)
        ids_path.write_text(json.dumps(ids))
    print(f"  BY plan ids: {len(ids)}")

    det_path = out / "diplan_details.ndjson"
    done: set[str] = set()
    if det_path.exists():
        for line in det_path.open(encoding="utf-8"):
            try:
                done.add(json.loads(line)["id"])
            except (ValueError, KeyError):
                continue
    todo = [i for i in ids if i not in done]
    print(f"  BY details: {len(done)} present, {len(todo)} to fetch")

    def one(pid: str):
        try:
            d = json.loads(fetch(DIPLAN + urllib.parse.quote(pid), timeout=120, retries=4))
        except SystemExit:
            return None
        a = d.get("data", {}).get("attributes", d)
        return {k: a.get(k) for k in DIPLAN_KEEP}

    with det_path.open("a", encoding="utf-8") as fh, ThreadPoolExecutor(max_workers=6) as pool:
        for n, rec in enumerate(pool.map(one, todo), 1):
            if rec and rec.get("id"):
                fh.write(json.dumps(rec, ensure_ascii=False) + "\n")
            if n % 2000 == 0:
                fh.flush()
                print(f"  BY details {n}/{len(todo)}")


def dl_sl(out: Path, resume: bool) -> None:
    """Saarland: per-Gemeinde INSPIRE PLU WFS hosted by the LVGL (license
    assumed for this internal build — the services state 'Alle Nutzungsarten
    sind frei' with copyright retained, no named license). The service list
    is read live from geoportal.saarland.de/spatial-objects/."""
    import html as htmllib
    import re

    out.mkdir(parents=True, exist_ok=True)
    index = fetch("https://geoportal.saarland.de/spatial-objects/").decode("utf-8")
    rows = re.findall(r'href="[^"]*spatial-objects/(\d+)[^"]*"[^>]*>(.*?)</a>', index, re.S)
    services: dict[str, str] = {}
    for sid, title in rows:
        title = htmllib.unescape(re.sub(r"<[^>]+>", "", title)).strip()
        m = re.search(r"Geplante Bodennutzung Bebauungspläne (.+?) \(WFS", title)
        if m:
            services.setdefault(sid, m.group(1))
    print(f"  SL services: {len(services)}")
    meta = {}
    for sid, gemeinde in sorted(services.items()):
        info = json.loads(fetch(f"https://geoportal.saarland.de/spatial-objects/{sid}?f=json"))
        base = (info.get("accessUrl") or "").rstrip("?")
        if not base:
            print(f"  SL {gemeinde}: no accessUrl, skipped")
            continue
        meta[f"sl{sid}"] = gemeinde
        page_wfs(out, f"sl{sid}", base, "plu:SpatialPlan", count=500, resume=resume)
        time.sleep(1)
    (out / "services.json").write_text(json.dumps(meta, ensure_ascii=False))


DOWNLOADERS = {
    "01": dl_sh,
    "09": dl_by,
    "10": dl_sl,
    "07": dl_rp,
    "08": dl_bw,
    "02": dl_hh,
    "04": dl_hb,
    "05": dl_nrw,
    "11": dl_be,
    "12": dl_bb,
    "13": dl_mv,
    "14": dl_sn,
    "15": dl_st,
    "16": dl_th,
}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--land", required=True)
    ap.add_argument("--resume", action="store_true")
    args = ap.parse_args()
    if args.land not in DOWNLOADERS:
        raise SystemExit(f"no downloader for {args.land}; have: {sorted(DOWNLOADERS)}")
    out = Path(f"downloads/bplan_{args.land}")
    DOWNLOADERS[args.land](out, args.resume)
    print("done")


if __name__ == "__main__":
    main()
