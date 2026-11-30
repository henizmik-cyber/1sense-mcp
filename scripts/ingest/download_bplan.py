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
    """Bayern via DiPlanPortal (national DiPlanung portal). The listing pages at most 10,000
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
    """Saarland: per-Gemeinde INSPIRE PLU WFS hosted by the LVGL (the
    services state 'Alle Nutzungsarten sind frei' with copyright retained).
    The service list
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


HGIS = "https://www.hannover-gis.de"
HGIS_FS = "Library://Hannover/GIS/Data/BPLANUEBERSICHT_SDF.FeatureSource"


def dl_ni(out: Path, resume: bool) -> None:
    """Niedersachsen: the Minonexus GeoPackage is fetched by hand (see
    docs/zoning-inventory.md); this adds the Landeshauptstadt Hannover, which
    Minonexus lacks. Source: the city's public B-Plan viewer
    (hannover-gis.de/GIS/?thema=3, "Bebauungspläne rechtsverbindlich"). Its
    MapGuide backend hands every anonymous visitor a session id in the page
    HTML — no login, token or key. Outlines are EPSG:25832, one feature per
    Teilfläche, keyed BPlanUID = <plan nr>X<Änderung>. Names, status and PDF
    file names come from the viewer's per-plan detail fragment."""
    import re

    out.mkdir(parents=True, exist_ok=True)
    feats_path = out / "hannover_features.json"
    if not (resume and feats_path.exists()):
        page = fetch(f"{HGIS}/GIS/?thema=3").decode("utf-8", "replace")
        m = re.search(r'session: "([^"]+)"', page)
        if not m:
            raise SystemExit("hannover-gis: no viewer session in page")
        sid = m.group(1)
        feats, lo, step = [], 0, 250
        while True:
            params = {
                "OPERATION": "SELECTFEATURES", "VERSION": "4.0.0", "SESSION": sid,
                "RESOURCEID": HGIS_FS, "CLASSNAME": "Schema1:BPlanUebersicht",
                "FORMAT": "application/json", "CLEAN": "1",
                "FILTER": f"FeatId >= {lo} AND FeatId < {lo + step}",
            }
            body = json.loads(fetch(f"{HGIS}/mapguide/mapagent/mapagent.fcgi?"
                                    + urllib.parse.urlencode(params)))
            got = body.get("features") or []
            feats += got
            print(f"  hannover features FeatId {lo}..{lo + step}: {len(got)} (total {len(feats)})")
            if not got and lo > 3000:
                break
            lo += step
            time.sleep(0.5)
        feats_path.write_text(json.dumps({"type": "FeatureCollection", "features": feats}))
    feats = json.loads(feats_path.read_text())["features"]
    nrs = sorted({m.group(1) for f in feats
                  if (m := re.match(r"^(.+)X\d+$", (f["properties"].get("BPlanUID") or "")))})
    det_dir = out / "hannover_details"
    det_dir.mkdir(exist_ok=True)
    print(f"  hannover: {len(feats)} features, {len(nrs)} plan numbers")
    for i, nr in enumerate(nrs):
        path = det_dir / f"{re.sub(r'[^0-9A-Za-z_-]', '_', nr)}.html"
        if path.exists() and path.stat().st_size > 0:
            continue
        url = (f"{HGIS}/GIS/bplan/bpdetails.action?layername=BPLANUEBERSICHT&"
               + urllib.parse.urlencode({"bebauungsplannr": nr}))
        path.write_bytes(fetch(url, timeout=60))
        if i % 100 == 0:
            print(f"  details {i}/{len(nrs)}")
        time.sleep(0.4)
    dl_region_hannover(out, resume)


LGH_WFS = ("https://inspire.govconnect.de/ows/services/"
           "org.52.b60f142d-fffa-4f86-9270-9e83e35ee1f5_wfs")
# ArcGIS layers: only plan fields are requested — the services also carry
# case-worker names, phone numbers and e-mails, which never leave the server.
NEUSTADT_MS = ("https://geoportal.hannit.de/arcgis/rest/services/Neustadt/"
               "Neustadt_BPlan_Uebersicht/MapServer")
REGION_ARCGIS = {  # name: (layer url, outFields, order field)
    "garbsen": ("https://services-eu1.arcgis.com/ulZomc3gbSlfR0Li/arcgis/rest/services/"
                "BPlan_Sicht/FeatureServer/0",
                "FID,PLAN_NR,PLANNAME,STAND,FASSUNG,Urkunde,Datum_Inkrafttreten", "FID"),
    "lehrte": ("https://hosting.ipsyscon.de/arcgis/rest/services/Lehrte/"
               "lehrte_bauleitplanung/MapServer/2",
               "OBJECTID,PLAN_NR,PLANNAME,STAND,FASSUNG,INKRAFT,URKUNDE,URL", "OBJECTID"),
    # Neustadt a. Rbge.: layer 3 is the overview, layer 1 two plans kept apart.
    "neustadt": (NEUSTADT_MS + "/3", "OBJECTID,NUMMER,ZUSATZ,NAME,DATUM,GEMARKUNG,KOMBI",
                 "OBJECTID"),
    "neustadt_extra": (NEUSTADT_MS + "/1", "OBJECTID,NUMMER,ZUSATZ,NAME,DATUM,GEMARKUNG,KOMBI",
                       "OBJECTID"),
}
# XPlanGML WFS on GovConnect (dl-de/zero-2.0), GeoJSON in CRS84.
REGION_XPLAN = {
    "pattensen": ("https://inspire.govconnect.de/ows/services/"
                  "org.111.1986d73c-9827-4862-a7a4-042249205530_wfs"),
    "hemmingen": ("https://inspire.govconnect.de/ows/services/"
                  "org.82.fcad1e8b-56b1-4b93-bc83-4b81a94e370f_wfs"),
}


def dl_region_hannover(out: Path, resume: bool) -> None:
    """Named plans for Region-Hannover municipalities with public services
    (Minonexus has their outlines without names): Langenhagen (INSPIRE PLU
    WFS, CC BY 4.0), Garbsen (ArcGIS Online FeatureServer), Lehrte (ArcGIS
    MapServer)."""
    for typ in ("SpatialPlan", "OfficialDocumentation"):
        path = out / f"langenhagen_{typ}.json"
        if resume and path.exists():
            continue
        feats, start = [], 0
        while True:
            params = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
                      "TYPENAMES": f"plu:{typ}", "COUNT": "500", "STARTINDEX": str(start),
                      "OUTPUTFORMAT": "application/json"}
            got = json.loads(fetch(LGH_WFS + "?" + urllib.parse.urlencode(params)))["features"]
            feats += got
            if len(got) < 500:
                break
            start += 500
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats}))
        print(f"  langenhagen {typ}: {len(feats)}")
    for name, base in REGION_XPLAN.items():
        path = out / f"{name}_BP_Plan.json"
        if resume and path.exists():
            continue
        params = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
                  "TYPENAMES": "xplan:BP_Plan", "OUTPUTFORMAT": "application/json"}
        feats = json.loads(fetch(base + "?" + urllib.parse.urlencode(params)))["features"]
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats}))
        print(f"  {name} BP_Plan: {len(feats)}")
    for name, (layer, fields, order) in REGION_ARCGIS.items():
        path = out / f"{name}.geojson"
        if resume and path.exists():
            continue
        feats, offset = [], 0
        while True:
            params = {"where": "1=1", "outFields": fields, "outSR": "4326",
                      "f": "geojson", "resultOffset": str(offset),
                      "resultRecordCount": "500", "orderByFields": order}
            got = json.loads(fetch(layer + "/query?" + urllib.parse.urlencode(params)))
            batch = got.get("features") or []
            feats += batch
            if len(batch) < 500:
                break
            offset += 500
            time.sleep(0.5)
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats}))
        print(f"  {name}: {len(feats)}")


DOWNLOADERS = {
    "03": dl_ni,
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
