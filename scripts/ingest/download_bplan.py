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
import re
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
    dl_seelze_laatzen(out, resume)
    dl_cities_ni(out, resume)
    dl_cities_ni_2(out, resume)
    dl_cities_ni_3(out, resume)
    dl_cities_ni_4(out, resume)
    dl_cities_ni_5(out, resume)
    dl_cities_ni_6(out, resume)
    dl_cities_ni_7(out, resume)
    dl_cities_ni_8(out, resume)
    dl_cities_ni_9(out, resume)
    dl_lklg(out, resume)
    dl_ni_weser_ems(out, resume)
    dl_govconnect(out, resume)
    dl_ni_districts(out, resume)
    dl_ni_west(out, resume)
    dl_lkcux(out, resume)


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
    # ipsyscon "Planauskunft" (layer 1 = Geltungsbereich B-Pläne). Uetze's
    # URKUNDE is a relative path under hosting.ipsyscon.de/dokumente_uetze/.
    "uetze": ("https://hosting.ipsyscon.de/arcgis/rest/services/Uetze/uetze_planauskunft/MapServer/1",
              "OBJECTID,PLAN_NR,PLANNAME,FASSUNG,STAND,BPRECHTSSTAND,INKRAFT,URKUNDE",
              "OBJECTID"),
    "wennigsen": ("https://hosting.ipsyscon.de/arcgis/rest/services/Wennigsen/"
                  "wennigsen_planauskunft/MapServer/1",
                  "OBJECTID,PLAN_NR,PLANNR,PLANNAME,FASSUNG,STAND,BPRECHTSSTAND,INKRAFT,URKUNDE,"
                  "ORTSTEILNAME", "OBJECTID"),
    # Ansprechpartner (person names) is deliberately not requested.
    "burgwedel": ("https://burgwedel-service.de/arcgis/rest/services/Flaechen/"
                  "B_Plan_Uebersicht/MapServer/0",
                  "OBJECTID,Bplannr,Bplanname,Ortschaft,Rechtskraft,Fassung_Planstand,"
                  "Bemerkungen,PlanURL", "OBJECTID"),
}
# NOLIS map REST (town websites' plan pages): one GET returns all plans of the
# NOLIS-wide "Bebauungspläne" category with GeoJSON (WGS84) in `geo`.
NOLIS_BPLAN_CATEGORY = "16cd8961-b465-4d41-b7eb-bbf5edbf9d05"
REGION_NOLIS = {
    "wedemark": "https://maps-wedemark.nolis-manager.de",
    "wunstorf": "https://navigator.wunstorf.de",
    "gehrden": "https://navigator.gehrden.de",
    "springe": "https://geoportal.springe.de",
    "sehnde": "https://stadtplan.sehnde.de",
    "ronnenberg": "https://maps-ronnenberg.nolis-manager.de",
    # Landkreis Stade navigator: Hansestadt Stade (and Buxtehude, which the
    # ingest takes from the Landkreis layer instead).
    "stade": "https://navigator.landkreis-stade.de",
    "bergen": "https://navigator.stadt-bergen.de",  # Stadt Bergen, Landkreis Celle
    # Landkreis Schaumburg navigator: SG Niedernwöhren, Obernkirchen, SG Sachsenhagen
    "schaumburg": "https://navigator.sachsenhagen.de",
}
SEELZE_WFS = "https://geodata.o-sp.de/service/seelze.cgi"  # o-sp.de/seelze/opendata, dl-de/by-2.0
LAATZEN_LIST = "https://www.laatzen.de/de/mod/4,91,1191/ajax/1/objectList/"


def dl_seelze_laatzen(out: Path, resume: bool) -> None:
    """Seelze: MapServer WFS (bebauungsplaene, GeoJSON). Laatzen: the plan
    search on laatzen.de — a name list, then one request per plan for its
    Geltungsbereich (MultiPolygon WKT, EPSG:25832)."""
    path = out / "seelze.geojson"
    if not (resume and path.exists()):
        params = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
                  "TYPENAMES": "ms:bebauungsplaene", "SRSNAME": "EPSG:4326",
                  "OUTPUTFORMAT": "application/json; subtype=geojson"}
        body = json.loads(fetch(SEELZE_WFS + "?" + urllib.parse.urlencode(params)))
        path.write_text(json.dumps(body, ensure_ascii=False))
        print(f"  seelze: {len(body.get('features') or [])}")
    path = out / "laatzen.json"
    if resume and path.exists():
        return
    base = {"coder": "140953,1191", "outputFormat": "JSON", "requestName": "objectList"}
    names = json.loads(fetch(LAATZEN_LIST + "?" + urllib.parse.urlencode(
        {**base, "detailSearch": "false", "term": "", "NAME": "", "NAME_id": ""})))
    plans = []
    for it in names.get("resultList") or []:
        title, ident = (it.get("title") or "").strip(), it.get("identifier")
        if not title or not ident:
            continue  # one entry has no title
        det = json.loads(fetch(LAATZEN_LIST + "?" + urllib.parse.urlencode(
            {**base, "detailSearch": "true", "NAME": title, "NAME_id": str(ident),
             "crs": "EPSG:25832"})))
        hit = next((r for r in det.get("resultList") or []
                    if str(r.get("identifier")) == str(ident)), None)
        geom = (hit or {}).get("geometry")
        plans.append({"identifier": ident, "title": title,
                      "wkt": geom.get("wkt") if isinstance(geom, dict) else None})
        time.sleep(0.3)
    path.write_text(json.dumps(plans, ensure_ascii=False))
    print(f"  laatzen: {len(plans)} ({sum(1 for p in plans if p['wkt'])} with geometry)")
# Older NOLIS "Navigator": anonymous cookie session, search form POSTs, then
# /features/vectors/ (EPSG:25832) + one object-bplan call per plan for
# Nummer/Status/plan page. Burgdorf's TLS cert does not match → http.
REGION_NOLIS_OLD = {
    "barsinghausen": ("https://navigator.barsinghausen.de", 20002),
    "burgdorf": ("http://navigator.burgdorf.de", 20500),
}


def dl_nolis_old(out: Path, name: str, base: str, owner: int, resume: bool) -> None:
    import html as htmllib
    import http.cookiejar
    import re

    path = out / f"{name}_nolis_old.json"
    if resume and path.exists():
        return
    opener = urllib.request.build_opener(
        urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))

    def call(url, data=None):
        req = urllib.request.Request(url, headers={"User-Agent": UA},
                                     data=urllib.parse.urlencode(data).encode() if data else None)
        with opener.open(req, timeout=120) as resp:
            return resp.read()

    call(base + "/")
    call(base + "/search/select/", {"thema": "9", "suche": "0"})
    form = {"thema": "9", "text": "", "textoption": "0", "bplan_typ": "b",
            "bplan_ablauf": "0", "bplan_status": "0"}
    call(base + "/search/search/", form)
    vectors = json.loads(call(base + "/features/vectors/?1"))
    plans = []
    for key, v in vectors.items():
        m = re.match(r"^bplan-(\d+)-(\d+)$", key)
        if not m:
            continue
        pid = m.group(1)
        polys = [g.get("geometry") for g in v.get("geo") or [] if g.get("geometry")]
        title = ""
        if v.get("geo"):
            t = re.search(r"<h2>(.*?)</h2>", (v["geo"][0].get("properties") or {}).get("title") or "")
            title = htmllib.unescape(t.group(1)).strip() if t else ""
        det = call(base + "/search/object-bplan/", {"id": pid, "owner": str(owner)}).decode(
            "utf-8", "replace")

        def row(label, det=det):
            r = re.search(rf"{label}:</th>\s*<td[^>]*>(.*?)</td>", det, re.S)
            return htmllib.unescape(re.sub(r"<[^>]+>", "", r.group(1))).strip() or None if r else None
        page = re.search(r"https?://www\.[a-z-]+\.de/regional/bauleitplanung/[^\"'&\s]+", det)
        plans.append({"id": pid, "title": title or None, "number": row("Nummer"),
                      "status": row("Status"), "page": page.group(0) if page else None,
                      "geometries": polys})
        time.sleep(0.3)
    path.write_text(json.dumps(plans, ensure_ascii=False))
    print(f"  {name} (NOLIS navigator): {len(plans)}")
# XPlanGML WFS on GovConnect (dl-de/zero-2.0), GeoJSON in CRS84.
REGION_XPLAN = {
    "pattensen": ("https://inspire.govconnect.de/ows/services/"
                  "org.111.1986d73c-9827-4862-a7a4-042249205530_wfs"),
    "hemmingen": ("https://inspire.govconnect.de/ows/services/"
                  "org.82.fcad1e8b-56b1-4b93-bc83-4b81a94e370f_wfs"),
}


HILDESHEIM_WFS = ("https://services.gdi.stadt-hildesheim.de/ows/services/"
                  "org.2.75925358-79cc-4fa7-81de-bc9f0adcda9f_wfs")
BRAUNSCHWEIG_MS = ("https://geoportal.braunschweig.de/arcgis/rest/services/"
                   "BPlanKat_Net_WMS/MapServer")


GOETTINGEN_LAYER = ("https://geoportal.goettingen.de/arcgis/rest/services/Inspire/"
                    "Inspire_Internet/MapServer/0")
WOLFSBURG_WFS = ("https://gdiservices.stadt.wolfsburg.de/geoserver/"
                 "inspire_bebauungsplanuebersicht/wfs")
# Wolfsburg's layer also carries contact person/phone/e-mail: dropped before
# anything is written.
WOLFSBURG_DROP = {"ansprechpartner", "telefon", "email"}


def dl_cities_ni_2(out: Path, resume: bool) -> None:
    """Göttingen (INSPIRE PLU layer on ArcGIS, dl-de/by-2.0) and Wolfsburg
    (INSPIRE download WFS on GeoServer, dl-de/by-2.0)."""
    path = out / "goettingen.geojson"
    if not (resume and path.exists()):
        fields = ("OBJECTID,PLAN_NR,BNR,officialTitle,Bezeichnung,NR_AENDERU,FASSUNG,"
                  "validFrom,INKRAFT,STAND,PLANARTTXT,planDocument")
        params = {"where": "1=1", "outFields": fields, "outSR": "4326", "f": "geojson",
                  "resultRecordCount": "1000", "orderByFields": "OBJECTID"}
        body = json.loads(fetch(GOETTINGEN_LAYER + "/query?" + urllib.parse.urlencode(params)))
        if "error" in body:
            raise SystemExit(f"goettingen: {body['error']}")
        path.write_text(json.dumps(body, ensure_ascii=False))
        print(f"  goettingen: {len(body.get('features') or [])}")
    path = out / "wolfsburg.geojson"
    if not (resume and path.exists()):
        params = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
                  "TYPENAMES": "inspire_bebauungsplanuebersicht:bebauungsplanuebersicht",
                  # Native EPSG:25832: reprojected 4326 output is rounded to 2
                  # decimals by the server (~1 km) — useless at plan scale.
                  "OUTPUTFORMAT": "application/json"}
        body = json.loads(fetch(WOLFSBURG_WFS + "?" + urllib.parse.urlencode(params)))
        feats = body.get("features") or []
        for f in feats:
            f["properties"] = {k: v for k, v in (f.get("properties") or {}).items()
                               if k not in WOLFSBURG_DROP}
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                                   ensure_ascii=False))
        print(f"  wolfsburg: {len(feats)}")


OSNABRUECK_MS = "https://geo.osnabrueck.de/arcgis/rest/services/bplan/MapServer"
OLDENBURG_MS = ("https://gis4ol.oldenburg.de/portal/sharing/servers/"
                "b0a09ae4c16f48e09d380fb5208427b3/rest/services/FD400/"
                "FD400_Bebauungsplanauskunft/MapServer")
# Oldenburg: the status is the layer. 12 rechtsverbindlich, 7 in Aufstellung.
OLDENBURG_LAYERS = {12: "rechtsverbindlich", 7: "in Aufstellung"}


def _arcgis_all(layer: str, fields: str, order: str) -> list:
    feats, offset = [], 0
    while True:
        params = {"where": "1=1", "outFields": fields, "outSR": "4326", "f": "geojson",
                  "resultOffset": str(offset), "resultRecordCount": "1000",
                  "orderByFields": order}
        got = json.loads(fetch(layer + "/query?" + urllib.parse.urlencode(params)))
        if "error" in got:
            raise SystemExit(f"{layer}: {got['error']}")
        batch = got.get("features") or []
        feats += batch
        if len(batch) < 1000:
            return feats
        offset += 1000


def dl_cities_ni_3(out: Path, resume: bool) -> None:
    """Osnabrück (ArcGIS MapServer, dl-de/by-2.0) and Oldenburg (ArcGIS
    Enterprise MapServer, public portal item). Only plan fields are
    requested — both services also hold staff/investor contact data."""
    import html as htmllib
    import re

    path = out / "osnabrueck.json"
    if not (resume and path.exists()):
        binding = _arcgis_all(OSNABRUECK_MS + "/3", "OBJECTID_1,B_PLAN_NR,Bezeichnung,Stadtteil,"
                              "Verfahrsstand,PDF_Datei,XPlan_GML", "OBJECTID_1")
        pending = _arcgis_all(OSNABRUECK_MS + "/5", "OBJECTID,B_PLAN_NR,Bezeichnung,Stadtteil,"
                              "Verfahrensstand", "OBJECTID")
        # Names for plans without Bezeichnung: the viewer's info popup. Only
        # Bezeichnung and the first Inkrafttreten date are kept; the popup's
        # staff names and phone numbers are never written anywhere.
        for i, f in enumerate(binding):
            p = f["properties"]
            if (p.get("Bezeichnung") or "").strip():
                continue
            text = ""
            for attempt in range(1, 5):
                try:
                    req = urllib.request.Request(
                        "https://geo.osnabrueck.de/bplan/php/bplan_info2020.php",
                        data=urllib.parse.urlencode({"ObjID": p["OBJECTID_1"]}).encode(),
                        headers={"User-Agent": UA})
                    with urllib.request.urlopen(req, timeout=60) as resp:
                        text = resp.read().decode("utf-8", "replace")
                    break
                except Exception:  # noqa: BLE001 — transient; name stays NULL if all fail
                    time.sleep(attempt * 5)
            plain = re.sub(r"\s+", " ", htmllib.unescape(re.sub(r"<[^>]+>", " ", text)))
            m = re.search(r"Bezeichnung:\s*(.*?)\s*(?:Größe:|B-Plan PDF:|$)", plain)
            d = re.search(r"Inkrafttreten:\s*(\d{2}\.\d{2}\.\d{4})", plain)
            p["popup_name"] = m.group(1).strip() if m else None
            p["popup_inkraft"] = d.group(1) if d else None
            if i % 100 == 0:
                print(f"  osnabrueck popups {i}/{len(binding)}")
            time.sleep(0.3)
        path.write_text(json.dumps({"binding": binding, "pending": pending}, ensure_ascii=False))
        print(f"  osnabrueck: {len(binding)} rechtsverbindlich, {len(pending)} im Verfahren")
    path = out / "oldenburg.json"
    if not (resume and path.exists()):
        layers = {}
        for lid in OLDENBURG_LAYERS:
            feats = _arcgis_all(f"{OLDENBURG_MS}/{lid}", "OBJECTID,Planverfahren,Name,Art,"
                                "rechtsverbindlich", "OBJECTID")
            oids = [f["properties"]["OBJECTID"] for f in feats]
            atts: dict = {}
            for k in range(0, len(oids), 100):
                q = {"objectIds": ",".join(map(str, oids[k:k + 100])), "f": "json"}
                got = json.loads(fetch(f"{OLDENBURG_MS}/{lid}/queryAttachments?"
                                       + urllib.parse.urlencode(q)))
                for grp in got.get("attachmentGroups") or []:
                    atts[str(grp["parentObjectId"])] = [
                        {"id": a["id"], "name": a.get("name")}
                        for a in grp.get("attachmentInfos") or []]
                time.sleep(0.3)
            for f in feats:
                f["properties"]["attachments"] = atts.get(str(f["properties"]["OBJECTID"]), [])
            layers[str(lid)] = feats
            print(f"  oldenburg layer {lid}: {len(feats)} ({len(atts)} with attachments)")
        path.write_text(json.dumps(layers, ensure_ascii=False))


CELLE_WFS = ("https://inspire.govconnect.de/ows/services/"
             "org.45.948920b7-73af-44bd-a804-b87d3de265f1_wfs")
SALZGITTER_LAYER = ("https://services7.arcgis.com/trmg2NhJbLzZxYMC/arcgis/rest/services/"
                    "BPlan_Bereiche/FeatureServer/0")
CELLE_DROP = {"Sachbearbeiter", "Telefon", "EMail"}


def dl_cities_ni_4(out: Path, resume: bool) -> None:
    """Celle (GovConnect WFS 'kdo_planung', dl-zero-de/2.0) and Salzgitter
    (ArcGIS Online FeatureServer behind SZMaps). Celle's GeoJSON output is
    truncated and its multi-feature GML repeats one geometry id, so the CSV
    output (one WKT per row, EPSG:25832) is used; contact columns dropped."""
    import csv
    import io

    path = out / "celle.json"
    if not (resume and path.exists()):
        params = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
                  "TYPENAMES": "ogr:kdo_planung", "OUTPUTFORMAT": "text/csv",
                  "SRSNAME": "urn:ogc:def:crs:EPSG::25832"}
        text = fetch(CELLE_WFS + "?" + urllib.parse.urlencode(params)).decode("utf-8", "replace")
        rows = [{k: v for k, v in r.items() if k not in CELLE_DROP}
                for r in csv.DictReader(io.StringIO(text))]
        path.write_text(json.dumps(rows, ensure_ascii=False))
        print(f"  celle: {len(rows)}")
    path = out / "salzgitter.geojson"
    if not (resume and path.exists()):
        feats = _arcgis_all(SALZGITTER_LAYER, "OBJECTID,Kurzbezeichnung,"
                            "Bezeichnung_des_Bebauungsplanes,Ortsteil,Rechtskraft,Pfad_Plan",
                            "OBJECTID")
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                                   ensure_ascii=False))
        print(f"  salzgitter: {len(feats)}")


GOSLAR_LAYER = ("https://services3.arcgis.com/X0EQlGp2g40JN62M/arcgis/rest/services/"
                "Bebauungsplan%C3%BCbersicht/FeatureServer/0")
WOLFENBUETTEL_LAYER = ("https://gis.wolfenbuettel.de/arcgis/rest/services/themenkarten/"
                       "Planauskunft/MapServer/1")
LKWF_LAYER = "https://geoportal.lkwf.de/arcgis/rest/services/fachdaten/FB60_extern/MapServer/1"
HAMELN_WMS = "https://buergergis.hameln.de/wms/Buergergis_Bebauungsplanauskunft"
HAMELN_LAYERS = {
    "bplan": "view_bplan_uebersicht_e5ad16a7_b764_402a_9a64_f903abb05291",
    "aenderung": "view_bplan_aenderung_179e5036_7ba1_41ac_bca4_6f24fa6a6263",
}


def dl_cities_ni_5(out: Path, resume: bool) -> None:
    """Goslar (ArcGIS Online FeatureServer), Wolfenbüttel (city ArcGIS for
    names/status; Landkreis ArcGIS only for which plan PDFs are public) and
    Hameln (QGIS Server, WMS only: GetFeatureInfo with the QGIS FILTER
    extension and WITH_GEOMETRY returns a whole layer in one call; EPSG:25832
    keeps full precision). Contact fields are never requested."""
    path = out / "goslar.geojson"
    if not (resume and path.exists()):
        feats = _arcgis_all(GOSLAR_LAYER, "OBJECTID,Bebauungsplannummer,Bezeichnung,"
                            "Datum_Rechtskraft,Bebauungsplan", "OBJECTID")
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                                   ensure_ascii=False))
        print(f"  goslar: {len(feats)}")
    path = out / "wolfenbuettel.json"
    if not (resume and path.exists()):
        city = _arcgis_all(WOLFENBUETTEL_LAYER, "OBJECTID,NUMMER,PLANNAME,FASSUNG,STAND,"
                           "INKRAFT,PLANDATEI", "OBJECTID")
        params = {"where": "1=1", "outFields": "PlanDatei", "returnGeometry": "false",
                  "f": "json", "resultRecordCount": "2000"}
        lk = json.loads(fetch(LKWF_LAYER + "/query?" + urllib.parse.urlencode(params)))
        public = sorted({(f["attributes"].get("PlanDatei") or "").strip()
                         for f in lk.get("features") or []} - {""})
        path.write_text(json.dumps({"city": city, "public_pdfs": public}, ensure_ascii=False))
        print(f"  wolfenbuettel: {len(city)} plans, {len(public)} public PDFs")
    path = out / "hameln.json"
    if not (resume and path.exists()):
        layers = {}
        for key, lyr in HAMELN_LAYERS.items():
            params = {"SERVICE": "WMS", "VERSION": "1.3.0", "REQUEST": "GetFeatureInfo",
                      "LAYERS": lyr, "QUERY_LAYERS": lyr, "CRS": "EPSG:25832",
                      # No I/J: with a query point QGIS ignores FILTER and
                      # returns only what is under that pixel.
                      "BBOX": "518400,5767800,530800,5780200", "WIDTH": "900", "HEIGHT": "900",
                      "FILTER": f'{lyr}:"gid" > 0',
                      "FEATURE_COUNT": "5000", "INFO_FORMAT": "application/geo+json",
                      "WITH_GEOMETRY": "true"}
            # The server omits its intermediate certificate; Python's ssl
            # rejects that, the system curl completes the chain and verifies.
            import subprocess
            raw = subprocess.run(
                ["curl", "-sSf", "--max-time", "300", "-A", UA,
                 HAMELN_WMS + "?" + urllib.parse.urlencode(params)],
                capture_output=True, check=True).stdout
            body = json.loads(raw)
            layers[key] = body.get("features") or []
            print(f"  hameln {key}: {len(layers[key])}")
        path.write_text(json.dumps(layers, ensure_ascii=False))


CUXHAVEN_LAYER = ("https://services-eu1.arcgis.com/99shdGMh2vZUfG4R/arcgis/rest/services/"
                  "b_plaene/FeatureServer/1")  # Stadt Cuxhaven, ArcGIS Online
LKSTADE_LAYER = ("https://services1.arcgis.com/gj4UKoDigJC9AuBF/arcgis/rest/services/"
                 "Bebauungsplaene/FeatureServer/0")  # Landkreis Stade, without Stadt Stade
DELMENHORST_MAP = "https://www.o-sp.de/delmenhorst/karte"


def dl_cities_ni_6(out: Path, resume: bool) -> None:
    """Cuxhaven (city ArcGIS Online layer), the Landkreis Stade member towns
    (Landkreis ArcGIS Online layer) and Delmenhorst (o-sp.de plan map, which
    embeds every plan as inline GeoJSON in WGS84; open data, dl-de/by-2.0).
    Hansestadt Stade itself comes from the NOLIS navigator (REGION_NOLIS)."""
    path = out / "cuxhaven.geojson"
    if not (resume and path.exists()):
        feats = _arcgis_all(CUXHAVEN_LAYER, "OBJECTID,GMD_NAME,ORT,P_ART_K,P_ART_L,P_NR,P_NAME,"
                            "INKRAFT,Hyperlink", "OBJECTID")
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                                   ensure_ascii=False))
        print(f"  cuxhaven: {len(feats)}")
    path = out / "lkstade.geojson"
    if not (resume and path.exists()):
        feats = _arcgis_all(LKSTADE_LAYER, "OBJECTID,TYP,Plannummer,LANGNAME,GEMEINDE_S,"
                            "GEMEINDE_G,AGS,PDF_PlanZ", "OBJECTID")
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                                   ensure_ascii=False))
        print(f"  landkreis stade: {len(feats)}")
    path = out / "delmenhorst.geojson"
    if not (resume and path.exists()):
        page = fetch(DELMENHORST_MAP).decode("utf-8", errors="replace")
        marker = "planLayer=L.geoJson("
        i = page.find(marker)
        if i < 0:
            raise SystemExit("delmenhorst: inline plan layer not found")
        obj, _ = json.JSONDecoder().raw_decode(page[i + len(marker):])
        feats = [{"type": "Feature", "geometry": f.get("geometry"),
                  "properties": {k: (f.get("properties") or {}).get(k)
                                 for k in ("id", "name", "nr", "typ", "typname", "rdate",
                                           "statusname")}}
                 for f in obj.get("features") or []]
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                                   ensure_ascii=False))
        print(f"  delmenhorst: {len(feats)}")


NORDHORN_MS = "https://geo.nordhorn.org/server/rest/services/web/BPL/MapServer"
WHV_WMS = "https://service.wilhelmshaven.de/maps/wms/WHV_Bebauungsplaene_public"
EMDEN_OWS = "https://gis.stadtwerke-emden.de/services/bplan"  # MapServer, Stadtwerke Emden GIS


def _emden_popups(feats: list) -> list:
    """Emden's WFS has outlines only; number, Stadtteil and documents are in
    the WMS GetFeatureInfo HTML popup. Each outline is queried at an interior
    point; the GML answer (same order, with each hit's bbox) says which popup
    card belongs to this outline. Outlines stored twice (a plan and its
    amendment with one boundary) give several hits with the same bbox; they
    are assigned in data order when the counts agree. Anything else stays
    unmatched."""
    from shapely.geometry import shape
    shapes = [shape(f["geometry"]) for f in feats]
    seen_bounds: dict = {}
    rows = []
    for i, g in enumerate(shapes):
        own_key = tuple(round(v, 1) for v in g.bounds)
        occurrence = seen_bounds.get(own_key, 0)
        seen_bounds[own_key] = occurrence + 1
        twins = sum(1 for s in shapes if tuple(round(v, 1) for v in s.bounds) == own_key)
        pt = g.representative_point()
        bbox = f"{pt.x - 5},{pt.y - 5},{pt.x + 5},{pt.y + 5}"
        base = {"SERVICE": "WMS", "VERSION": "1.3.0", "REQUEST": "GetFeatureInfo",
                "LAYERS": "BPLAN_GRENZEN", "QUERY_LAYERS": "BPLAN_GRENZEN", "STYLES": "",
                "CRS": "EPSG:25832", "BBOX": bbox, "WIDTH": "11", "HEIGHT": "11",
                "I": "5", "J": "5", "FEATURE_COUNT": "20"}
        gml = fetch(EMDEN_OWS + "?" + urllib.parse.urlencode(
            {**base, "INFO_FORMAT": "application/vnd.ogc.gml"})).decode("utf-8", "replace")
        page = fetch(EMDEN_OWS + "?" + urllib.parse.urlencode(
            {**base, "INFO_FORMAT": "text/html"})).decode("utf-8", "replace")
        boxes = [tuple(round(float(v), 1) for v in re.split(r"[ ,]", m.strip()))
                 for m in re.findall(r"<gml:coordinates>([^<]+)</gml:coordinates>", gml)]
        cards = page.split('<div class="bplan-card">')[1:]
        hit = [k for k, b in enumerate(boxes) if b == own_key]
        rec = {"index": i}
        if len(cards) == len(boxes) and hit and len(hit) == twins:
            card = cards[hit[occurrence]]
            vals = re.findall(r'<div class="info-label">([^<]+)</div>\s*<div class="info-value">\s*([^<]*?)\s*</div>',
                              card)
            info = {k.strip(): v.strip() for k, v in vals}
            rec.update({"number": info.get("B-Plan"), "stadtteil": info.get("Stadtteil"),
                        "docs": re.findall(r'href="(https://geoportal-emden\.de/download/[^"]+)"',
                                           card)})
        rows.append(rec)
        time.sleep(0.2)
    return rows


def dl_cities_ni_7(out: Path, resume: bool) -> None:
    """Emden (Stadtwerke Emden MapServer: WFS outlines + WMS popups),
    Wilhelmshaven (QGIS Server WMS only: GetFeatureInfo text/xml with FILTER
    and WITH_GEOMETRY, WKT in EPSG:25832) and Nordhorn (city ArcGIS
    MapServer; contact fields are never requested)."""
    path = out / "nordhorn.json"
    if not (resume and path.exists()):
        layers = {
            "bplan": _arcgis_all(NORDHORN_MS + "/2", "OBJECTID,PLAN_NR,PLANNAME,STAND,FASSUNG,"
                                 "INKRAFT,Doc_Plan_1,Doc_Begr_1", "OBJECTID"),
            "satzung": _arcgis_all(NORDHORN_MS + "/3", "OBJECTID,PLAN_NR,PLANNAME,STAND,FASSUNG,"
                                   "INKRAFT,Dokument", "OBJECTID"),
            "sonstige": _arcgis_all(NORDHORN_MS + "/4", "OBJECTID,PLAN_NR,PLANNAME,STAND,FASSUNG,"
                                    "INKRAFT,Dokument", "OBJECTID"),
        }
        path.write_text(json.dumps(layers, ensure_ascii=False))
        print("  nordhorn:", {k: len(v) for k, v in layers.items()})
    path = out / "wilhelmshaven.json"
    if not (resume and path.exists()):
        lyr = "geltungsbereiche"
        params = {"SERVICE": "WMS", "VERSION": "1.3.0", "REQUEST": "GetFeatureInfo",
                  "LAYERS": lyr, "QUERY_LAYERS": lyr, "CRS": "EPSG:25832",
                  "BBOX": "428050,5928770,450680,5943980", "WIDTH": "900", "HEIGHT": "900",
                  "FILTER": f'{lyr}:"fid" > 0', "FEATURE_COUNT": "5000",
                  "INFO_FORMAT": "text/xml", "WITH_GEOMETRY": "true"}
        import xml.etree.ElementTree as ET
        root = ET.fromstring(fetch(WHV_WMS + "?" + urllib.parse.urlencode(params)))
        keep = ("Name", "BPlannummer", "Änderung", "Plan", "Bezeichnung", "Rechtkraftsdatum",
                "geometry")
        rows = []
        for feat in root.iter("Feature"):
            attrs = {a.get("name"): a.get("value") for a in feat.iter("Attribute")}
            rows.append({"id": feat.get("id"), **{k: attrs.get(k) for k in keep}})
        path.write_text(json.dumps(rows, ensure_ascii=False))
        print(f"  wilhelmshaven: {len(rows)}")
    path = out / "emden.json"
    if not (resume and path.exists()):
        params = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
                  "TYPENAMES": "ms:BPLAN_GRENZEN",
                  "OUTPUTFORMAT": "application/json; subtype=geojson; charset=utf-8"}
        feats = json.loads(fetch(EMDEN_OWS + "?" + urllib.parse.urlencode(params)))["features"]
        popups = _emden_popups(feats)
        path.write_text(json.dumps({"features": feats, "popups": popups}, ensure_ascii=False))
        print(f"  emden: {len(feats)} outlines, "
              f"{sum(1 for p in popups if p.get('number'))} matched popups")


LINGEN_LAYER = ("https://services-eu1.arcgis.com/mXFxBdDVD5n9z0Wr/arcgis/rest/services/"
                "Bebauungspl%C3%A4ne_Layer/FeatureServer/0")  # Stadt Lingen (Ems)
LKLEER_LAYER = "https://gis.lkleer.de/arcgis/rest/services/www_Bauleitplanung/MapServer/0"


def dl_cities_ni_8(out: Path, resume: bool) -> None:
    """Lingen (Ems) (city ArcGIS Online layer) and the Landkreis Leer
    Bauleitplanung service (all member municipalities incl. Stadt Leer).
    SACHBEARB/TELEFON/EMAIL are never requested."""
    path = out / "lingen.geojson"
    if not (resume and path.exists()):
        feats = _arcgis_all(LINGEN_LAYER, "OBJECTID,PLAN_NR,PLANNAME,FASSUNG,STAND,INKRAFT,"
                            "ORTSTEILNAME,Dokumente", "OBJECTID")
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                                   ensure_ascii=False))
        print(f"  lingen: {len(feats)}")
    path = out / "lkleer.geojson"
    if not (resume and path.exists()):
        # No pagination on this MapServer; maxRecordCount 10,000 > its 2,414 rows.
        params = {"where": "1=1", "outFields": "FID,PLANNAME,GEMEINDE,FASSUNG,URKUNDE,PLANART",
                  "outSR": "4326", "f": "geojson"}
        got = json.loads(fetch(LKLEER_LAYER + "/query?" + urllib.parse.urlencode(params)))
        if "error" in got or got.get("exceededTransferLimit"):
            raise SystemExit(f"landkreis leer: incomplete answer {str(got)[:200]}")
        path.write_text(json.dumps(got, ensure_ascii=False))
        print(f"  landkreis leer: {len(got.get('features') or [])}")


# MapSolution/ipsyscon "Planauskunft" schema (PLAN_NR, PLANNAME, FASSUNG,
# STAND, INKRAFT, URKUNDE, PLANART, GEMEINDE); SACHBEARB/TELEFON/EMAIL are
# never requested.
MAPSOL_FIELDS = "OBJECTID,PLAN_NR,PLANNAME,FASSUNG,STAND,INKRAFT,URKUNDE,PLANART,GEMEINDE"
NI9_ARCGIS = {
    # name: [(layer url, fields, kind)]
    "verden": [("https://gis.verden.de/arcgis/rest/services/Bauleitplanung_public/MapServer/1",
                MAPSOL_FIELDS, "bplan"),
               ("https://gis.verden.de/arcgis/rest/services/Bauleitplanung_public/MapServer/3",
                MAPSOL_FIELDS, "satzung")],
    "achim": [("https://gis.achim.de/arcgis/rest/services/Planauskunft/MapServer/1",
               MAPSOL_FIELDS, "bplan"),
              ("https://gis.achim.de/arcgis/rest/services/Planauskunft/MapServer/5",
               MAPSOL_FIELDS, "satzung"),
              ("https://gis.achim.de/arcgis/rest/services/Planauskunft/MapServer/13",
               MAPSOL_FIELDS, "sonstige")],
    "lkhelmstedt": [("https://hosting.ipsyscon.de/arcgis/rest/services/LK_Helmstedt/"
                     "LK_HE_Planauskunft/MapServer/1", MAPSOL_FIELDS, "bplan")],
    # Landkreis Rotenburg (Wümme), MRH geoportal source; KONTAKT is a municipal
    # web page, not requested anyway.
    "lkrow": [(f"https://gis.lk-row.de/server/rest/services/Geoportal_BPlaene_LKROW_MRH/MapServer/{n}",
               "OBJECTID,NAME,NUMMER,AENDERUNG,PLANART,GKZ,STADT,ORTSTEIL,INTERNALID,RECHTSURL_I,"
               "RECHTSDATUM",
               kind) for n, kind in ((7, "bplan"), (8, "satzung"), (9, "sonstige"))],
    "lkharburg": [("https://gis.itk-harburg.de/arcgis/rest/services/WMS/LKHarburg_Bebauungsplan/MapServer/0",
                   "OBJECTID,NAME,STADT,PLANART,RECHTSKRAFT,PLANZEICHNUNG", "bplan")],
    "lkdan": [("https://arcgis.luechow-dannenberg.de/arcgis/rest/services/WMS/BauleitplanungDAN_wms/MapServer/0",
               "OBJECTID,BPlan_Nr,PlanName,Inkraft,Plan_Typ,Gemeinde,HLin_Pln,HLin_Txt", "bplan"),
              ("https://arcgis.luechow-dannenberg.de/arcgis/rest/services/WMS/BauleitplanungDAN_wms/MapServer/1",
               "OBJECTID,AZ,SatzNam,Satztyp,Fassung,Gemeinde,HLin_Pln,HLin_Txt,Inkraft", "satzung")],
}


def dl_cities_ni_9(out: Path, resume: bool) -> None:
    """Verden, Achim (Landkreis Verden), Landkreis Rotenburg (Wümme),
    Landkreis Harburg, Landkreis Lüchow-Dannenberg and Landkreis Helmstedt —
    all public ArcGIS MapServers (the Rotenburg, Harburg and
    Lüchow-Dannenberg ones are the sources listed in the Metropolregion
    Hamburg geoportal). Stadt Bergen (Landkreis Celle) is a NOLIS navigator
    (REGION_NOLIS)."""
    for name, layers in NI9_ARCGIS.items():
        path = out / f"{name}.json"
        if resume and path.exists():
            continue
        got = {}
        for url, fields, kind in layers:
            got.setdefault(kind, []).extend(_arcgis_all(url, fields, "OBJECTID"))
        path.write_text(json.dumps(got, ensure_ascii=False))
        print(f"  {name}:", {k: len(v) for k, v in got.items()})
    # Landkreis Rotenburg's own MapServer/WFS withhold coordinates (empty
    # geometries), so the outlines come from LGV's MRH WFS copy (EPSG:25832);
    # the district attributes above supply current PDF links by internal id.
    path = out / "lkrow_mrh.geojson"
    if not (resume and path.exists()):
        feats, start = [], 0
        while True:
            params = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
                      "TYPENAMES": "mrh_row_bplan", "COUNT": "1000", "STARTINDEX": str(start),
                      "OUTPUTFORMAT": "application/geo+json"}
            batch = json.loads(fetch(MRH_ROW_WFS + "?" + urllib.parse.urlencode(params)))["features"]
            feats += batch
            if len(batch) < 1000:
                break
            start += 1000
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                                   ensure_ascii=False))
        print(f"  lkrow (MRH WFS): {len(feats)}")


MRH_ROW_WFS = "https://geodienste.hamburg.de/MRH_WFS_Rotenburg"
# Landkreis Lüneburg's MRH plan service (MapServer, one WFS layer per
# Samtgemeinde/Gemeinde; Hansestadt Lüneburg is not in it). GML only.
LKLG_OWS = "https://geoportal.lklg.net/wms/bauleitplanung_mrh"


LKOHZ_MS = "https://gis.landkreis-osterholz.de/arcgis/rest/services/www"
LKAUR_LAYER = ("https://gis.landkreis-aurich.de/server/rest/services/Planung/"
               "Bauleitplanung/MapServer/1")
GOVCONNECT_CSW = "https://inspire.govconnect.de/csw"


def dl_ni_weser_ems(out: Path, resume: bool) -> None:
    """Landkreis Osterholz (whole Kreis, PLANMANAGER schema; no pagination,
    maxRecordCount 2,500 > rows, so one query per layer) and Landkreis
    Aurich (all 15 municipalities; number + type only). Contact fields are
    never requested."""
    path = out / "lkohz.json"
    if not (resume and path.exists()):
        got = {}
        for kind, svc, pre in (("bplan", "BPlanWWW", "PLANMANAGER_B"),
                               ("satzung", "SPlanWWW", "PLANMANAGER_S")):
            fields = ",".join(f"{pre}.{f}" for f in (
                "OBJECTID", "PLANID", "PLANFASSID", "PLAN_NR", "PLANNAME", "GEMEINDE", "STAND",
                "FASSUNG", "INKRAFT", "URKUNDE", "PLANART")) + ",DOCS_Liste.Datei"
            params = {"where": "1=1", "outFields": fields, "outSR": "4326", "f": "geojson"}
            body = json.loads(fetch(f"{LKOHZ_MS}/{svc}/MapServer/0/query?"
                                    + urllib.parse.urlencode(params)))
            if "error" in body or body.get("exceededTransferLimit"):
                raise SystemExit(f"osterholz {svc}: incomplete {str(body)[:200]}")
            got[kind] = body.get("features") or []
        path.write_text(json.dumps(got, ensure_ascii=False))
        print("  landkreis osterholz:", {k: len(v) for k, v in got.items()})
    path = out / "lkaurich.geojson"
    if not (resume and path.exists()):
        feats = _arcgis_all(LKAUR_LAYER, "OBJECTID,NR,ART,STATUS,AMTSBLATT,Gemeinde", "OBJECTID")
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats},
                                   ensure_ascii=False))
        print(f"  landkreis aurich: {len(feats)}")


def _arcgis_by_ids(layer: str, fields: str, chunk: int = 400) -> dict:
    """Whole layer via returnIdsOnly + objectIds chunks — works on servers
    that reject resultOffset paging (Heidekreis) as well as the rest.
    Returns {"fields": layer field info (incl. coded-value domains),
    "features": GeoJSON features in EPSG:4326}."""
    info = json.loads(fetch(layer + "?f=json"))
    ids_body = json.loads(fetch(layer + "/query?" + urllib.parse.urlencode(
        {"where": "1=1", "returnIdsOnly": "true", "f": "json"})))
    if "error" in ids_body:
        raise SystemExit(f"{layer}: {ids_body['error']}")
    ids = sorted(ids_body.get("objectIds") or [])
    feats = []
    for i in range(0, len(ids), chunk):
        params = {"objectIds": ",".join(map(str, ids[i:i + chunk])), "outFields": fields,
                  "outSR": "4326", "f": "geojson"}
        got = json.loads(_post(layer + "/query", params))
        if "error" in got:
            raise SystemExit(f"{layer}: {got['error']}")
        feats += got.get("features") or []
    if len(feats) != len(ids):
        print(f"    warning {layer}: {len(feats)} of {len(ids)} features")
    return {"fields": info.get("fields") or [], "features": feats}


def _post(url: str, params: dict, retries: int = 5) -> bytes:
    data = urllib.parse.urlencode(params).encode()
    last = None
    for attempt in range(1, retries + 1):
        try:
            req = urllib.request.Request(url, data=data, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=180) as resp:
                return resp.read()
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(attempt * 5)
    raise SystemExit(f"FAILED POST {url}: {last}")


# Kreis/municipal ArcGIS layers found 2026-11-30 (see docs/zoning-inventory.md).
# Only plan facts are requested; SACHBEARB/TELEFON/EMAIL/I_*Individual*/
# Kontaktdaten/Adresse fields are never in outFields.
NI_DISTRICTS = {
    "lkhildesheim": [
        ("https://gis-services.landkreishildesheim.de/arcgis/rest/services/GeoPortal/Bauleitplanung/MapServer/0",
         "OBJECTID,NAME,NUMMER,FASSUNG,STADT,ORTSTEIL,RECHTDATUM,INTPLANART,RECHTSURL", "plan"),
        ("https://gis-services.landkreishildesheim.de/arcgis/rest/services/GeoPortal/Bauleitplanung/MapServer/1",
         "OBJECTID,NAME,NUMMER,FASSUNG,STADT,ORTSTEIL,RECHTDATUM,INTPLANART,RECHTSURL", "aenderung")],
    "lkwf": [("https://geoportal.lkwf.de/arcgis/rest/services/fachdaten/FB60_extern/MapServer/0",
              "OBJECTID,PlanNr,Planbezeichnung,Verfahrensstand,Verfahrensstand_,Dateiname,"
              "Samtgemeinde,SatzungEndung,Gemeinde", "plan")],
    "lknienburg": [
        (f"https://geoportal.lk-ni.de/server/rest/services/opengov/BPlaene_sonstigePlaene/MapServer/{n}",
         "*", kind) for n, kind in ((68, "bplan"), (121, "satzung"), (120, "satzung"),
                                    (148, "satzung"), (155, "satzung"))],
    "lkdiepholz": [
        ("https://geo.diepholz.de/arcgis/rest/services/Download/Planauskunft_Download_AGO/MapServer/1",
         "OBJECTID,PLANID,PLANNAME,PLAN_NR,GEMEINDE,FASSUNG,STAND,INKRAFT,PLANART", "bplan"),
        ("https://geo.diepholz.de/arcgis/rest/services/Download/Planauskunft_Download_AGO/MapServer/4",
         "OBJECTID,PLANID,PLANNAME,PLAN_NR,GEMEINDE,FASSUNG,STAND,INKRAFT,PLANART", "satzung")],
    "heidekreis": [("https://egov3.heidekreis.de/arcgis/rest/services/Geoportal/BPL_Geoportal/MapServer/0",
                    "BPL_BEZEICHNUNG,BPL_BEZEICHNUNG_TECH,BPL_STADT_GEM,BPL_STATUS,BPL_RECHT_DAT,URL",
                    "bplan")],
    "lkhamelnpyrmont": [
        ("https://gis.hameln-pyrmont.de/arcgis/rest/services/public/Planauskunft2021/MapServer/2",
         "OBJECTID,PLANNAME,PLAN_NR,GEMEINDE,FASSUNG,STAND,INKRAFT,PLANART,I_Linkage", "bplan"),
        ("https://gis.hameln-pyrmont.de/arcgis/rest/services/public/Planauskunft2021/MapServer/0",
         "OBJECTID,PLANNAME,PLAN_NR,GEMEINDE,FASSUNG,STAND,INKRAFT,PLANART,I_Linkage", "satzung"),
        ("https://gis.hameln-pyrmont.de/arcgis/rest/services/public/Planauskunft2021/MapServer/1",
         "OBJECTID,PLANNAME,PLAN_NR,GEMEINDE,FASSUNG,STAND,INKRAFT,PLANART,I_Linkage", "satzung")],
    "lkholzminden": [("https://gis.landkreis-holzminden.de/gisserver/rest/services/Themenkarten/"
                      "BPlaene_Themenkarte/MapServer/0",
                      "NR,NAME,ORTSTEIL,Rkraft,Kommune,Datei,Planname", "bplan")],
    "northeim": [("https://services9.arcgis.com/4rWCZjtvXr9LJlKG/arcgis/rest/services/"
                  "agol_bauleitplan_auskunft_gdb/FeatureServer/0",
                  "OBJECTID,PLAN_NR,PLANNAME,PLANART,GEMEINDE,STAND,FASSUNG,INKRAFT,URKUNDE", "bplan")],
    "lkgoslar": [
        ("https://webgis.landkreis-goslar.de/arcgis/rest/services/Fachdaten/Bebauungsplaene/MapServer/1",
         "OBJECTID,PLANNAME,PLAN_NR,GEMEINDE,FASSUNG,STAND,INKRAFT,URKUNDE,PLANART", "bplan"),
        ("https://webgis.landkreis-goslar.de/arcgis/rest/services/Fachdaten/Bebauungsplaene/MapServer/5",
         "OBJECTID,PLANNAME,PLAN_NR,GEMEINDE,FASSUNG,STAND,INKRAFT,URKUNDE,PLANART", "satzung")],
}


RIWA_WFS = "https://wms1.riwagis.de/geoserver/niedersachsen_bl/ows"
GRAFSCHAFT = "https://geo.grafschaft.de/arcgis/rest/services"
GRAFSCHAFT_GEM = {  # per-Gemeinde MapServers: service name -> layer id
    **{c: 0 for c in ("NH", "GD", "ES", "OW", "LA", "RI", "GT", "IB", "LG", "OH", "QU", "SA",
                      "WL", "WS")},
    **{c: 1 for c in ("BB", "GK", "HA", "HO", "IT")}, "WM": 2}
PAPENBURG_WFS = "https://geoportal.papenburg.de/services/wfs/bplan"


LKCUX_WMS = "https://cuxland-gis.landkreis-cuxhaven.de/wms/extern/bebauungsplaene_gdi"
LKCUX_LAYER = "Geltungsbereich der Plaene (Flaeche)"
LKCUX_BBOX = "460481,5900681,525062,5974487"  # Kreis extent, EPSG:25832 (from capabilities)


def dl_lkcux(out: Path, resume: bool) -> None:
    """Landkreis Cuxhaven (QGIS Server, WMS only; listed in the MRH service
    list). Attributes: GetFeatureInfo with the QGIS FILTER extension over the
    Kreis extent (geometry is not returned there). Outlines: the same
    service's GetMap in DXF format, where each polyline's layer is the plan's
    InternalID — joined at ingest."""
    path = out / "lkcux_attrs.json"
    if not (resume and path.exists()):
        params = {"SERVICE": "WMS", "VERSION": "1.3.0", "REQUEST": "GetFeatureInfo",
                  "LAYERS": LKCUX_LAYER, "QUERY_LAYERS": LKCUX_LAYER, "CRS": "EPSG:25832",
                  "BBOX": LKCUX_BBOX, "WIDTH": "900", "HEIGHT": "900",
                  "FILTER": f'{LKCUX_LAYER}:"internalid" IS NOT NULL',
                  "FEATURE_COUNT": "10000", "INFO_FORMAT": "application/geo+json"}
        body = json.loads(fetch(LKCUX_WMS + "?" + urllib.parse.urlencode(params), timeout=600))
        rows = [f.get("properties") or {} for f in body.get("features") or []]
        path.write_text(json.dumps(rows, ensure_ascii=False))
        print(f"  landkreis cuxhaven attributes: {len(rows)}")
    path = out / "lkcux.dxf"
    if not (resume and path.exists()):
        params = {"SERVICE": "WMS", "VERSION": "1.3.0", "REQUEST": "GetMap",
                  "LAYERS": LKCUX_LAYER, "STYLES": "", "CRS": "EPSG:25832", "BBOX": LKCUX_BBOX,
                  "WIDTH": "4000", "HEIGHT": "4570", "FORMAT": "application/dxf",
                  "FORMAT_OPTIONS": "MODE:NOSYMBOLOGY;LAYERATTRIBUTES:internalid"}
        path.write_bytes(fetch(LKCUX_WMS + "?" + urllib.parse.urlencode(params), timeout=600))
        print(f"  landkreis cuxhaven dxf: {path.stat().st_size} bytes")


def _riwa_rows(feats: list) -> list:
    """Plan facts from RIWA vianovis features: popup HTML reduced to
    Bezeichnung/Gemeinde/Datum/Status + document links; nothing else kept."""
    import html as htmllib
    rows = []
    for f in feats:
        p = f.get("properties") or {}
        h = p.get("txt_html") or ""
        cell = {m[0]: htmllib.unescape(re.sub(r"<[^>]+>", "", m[1])).strip()
                for m in re.findall(r"<tr class='([a-z_]+)'><th>[^<]*</th><td>(.*?)</td></tr>", h, re.S)}
        files = re.findall(r"<th>([^<]*)</th><td><a [^>]*href='([^']+)'", h)
        rows.append({"geometry": f.get("geometry"), "id": f.get("id"),
                     "nr_gmd": p.get("nr_gmd"), "gdesl": p.get("gdesl") or p.get("gemeinde_id"),
                     "art": p.get("kategorie_art"), "status": p.get("kategorie_status"),
                     "bezeichnung": cell.get("bezeichnung"), "gemeinde": cell.get("gemeinde"),
                     "datum": cell.get("datum_rechtsverb"),
                     "files": [{"label": a, "url": b} for a, b in files]})
    return rows


def dl_by_riwa(out: Path, resume: bool) -> None:
    """Bavarian RIWA (vianovis) B-Plan layers per Landkreis/Gemeinde
    (rechtskräftig + im Verfahren). The statewide `bayern_bp` workspace
    answers 401 and is not used; layers are enumerated from the public
    GetCapabilities."""
    dest = out / "riwa"
    dest.mkdir(parents=True, exist_ok=True)
    caps = fetch("https://wms1.riwagis.de/geoserver/ows?service=WFS&version=2.0.0&request=GetCapabilities",
                 timeout=300).decode("utf-8", "replace")
    names = sorted(set(re.findall(r"<(?:wfs:)?Name>([a-z0-9_]+:[a-z0-9_]+)</(?:wfs:)?Name>", caps)))
    want = [n for n in names
            if re.search(r"(_bp_rechtskraft|:bplan_rechtskraft|_bp_im_verfahren|:bplan_im_verfahren)$", n)
            and not n.startswith(("bayern_bp:", "niedersachsen_bl:", "neuanspach_gd:"))]
    for typ in want:
        path = dest / f"{typ.replace(':', '__')}.json"
        if resume and path.exists():
            continue
        ws = typ.split(":")[0]
        feats, start = [], 0
        try:
            while True:
                params = {"service": "WFS", "version": "2.0.0", "request": "GetFeature",
                          "typeNames": typ, "outputFormat": "application/json",
                          "srsName": "EPSG:25832", "count": "2000", "startIndex": str(start)}
                got = json.loads(fetch(f"https://wms1.riwagis.de/geoserver/{ws}/ows?"
                                       + urllib.parse.urlencode(params), timeout=300, retries=3))
                batch = got.get("features") or []
                feats += batch
                if len(batch) < 2000:
                    break
                start += 2000
        except (SystemExit, ValueError) as e:
            print(f"  {typ}: FAILED {str(e)[:100]}")
            continue
        path.write_text(json.dumps(_riwa_rows(feats), ensure_ascii=False))
        print(f"  {typ}: {len(feats)}")


def dl_ni_west(out: Path, resume: bool) -> None:
    """RIWA GeoServer (vianovis B-Pläne of LK Cloppenburg, Vechta, Ammerland,
    Friesland, Oldenburg and more; only plan facts are extracted from the
    popup HTML), Grafschaft Bentheim (Kreis layer + per-Gemeinde services),
    Meppen, Twist (ipsyscon) and Papenburg (MapServer WFS, GML)."""
    import html as htmllib
    path = out / "riwa.json"
    if not (resume and path.exists()):
        rows, start = [], 0
        while True:
            params = {"service": "WFS", "version": "2.0.0", "request": "GetFeature",
                      "typeNames": "niedersachsen_bl:niedersachsen_bl_bp_vianovis",
                      "outputFormat": "application/json", "srsName": "EPSG:25832",
                      "count": "2000", "startIndex": str(start), "sortBy": "fid_parent"}
            got = json.loads(fetch(RIWA_WFS + "?" + urllib.parse.urlencode(params)))
            batch = got.get("features") or []
            for f in batch:
                p = f.get("properties") or {}
                h = p.get("txt_html") or ""
                cell = {m[0]: htmllib.unescape(re.sub(r"<[^>]+>", "", m[1])).strip()
                        for m in re.findall(r"<tr class='([a-z_]+)'><th>[^<]*</th><td>(.*?)</td></tr>", h, re.S)}
                files = re.findall(r"<th>([^<]*)</th><td><a [^>]*href='([^']+)'", h)
                rows.append({"geometry": f.get("geometry"), "id": f.get("id"),
                             "nr_gmd": p.get("nr_gmd"), "gdesl": p.get("gdesl"),
                             "art": p.get("kategorie_art"), "status": p.get("kategorie_status"),
                             "bezeichnung": cell.get("bezeichnung"), "gemeinde": cell.get("gemeinde"),
                             "datum": cell.get("datum_rechtsverb"),
                             "files": [{"label": a, "url": b} for a, b in files]})
            if len(batch) < 2000:
                break
            start += 2000
        path.write_text(json.dumps(rows, ensure_ascii=False))
        print(f"  riwa: {len(rows)}")
    path = out / "grafschaft.json"
    if not (resume and path.exists()):
        got = {"kreis": _arcgis_by_ids(
            f"{GRAFSCHAFT}/REG_Geltungsbereiche/FeatureServer/0",
            "OBJECTID,PLAN_NR,PLANNAME,GEMEINDE,GEMEINDENR,STAND,FASSUNG,INKRAFT,PLANART,PLANID,URL")}
        # Service names as published (two are misspelled upstream).
        svc = {c: f"REG_Bebauungsplaene_{c}" for c in GRAFSCHAFT_GEM}
        svc.update(GD="REG_Bebaungsplaene_GD", EN="REG_Bebauunsplaene_EN")
        for code in list(GRAFSCHAFT_GEM) + ["EN"]:
            lyr = GRAFSCHAFT_GEM.get(code, 0)
            got[code] = _arcgis_by_ids(
                f"{GRAFSCHAFT}/{svc[code]}/MapServer/{lyr}",
                "OBJECTID,Gemeinde,Plan_Nr,Name_des_Plans,Art,Fassung,Rechtsstandtext,Stand,"
                "Inkrafttreten_Wirksamkeit")
        path.write_text(json.dumps(got, ensure_ascii=False))
        print("  grafschaft:", {k: len(v["features"]) for k, v in got.items()})
    path = out / "meppen.json"
    if not (resume and path.exists()):
        got = _arcgis_by_ids("https://geoportal.meppen.de/arcgis/rest/services/Portal/"
                             "PORTAL_Bebauungsplaene/MapServer/0",
                             "OBJECTID,BPlanNr,BPlan,BPlanBez,FassungNr,RechstkraftStatus,"
                             "RechtskraftSeit,URL_Datei")
        path.write_text(json.dumps(got, ensure_ascii=False))
        print(f"  meppen: {len(got['features'])}")
    path = out / "twist.json"
    if not (resume and path.exists()):
        tw = "https://hosting.ipsyscon.de/arcgis/rest/services/Twist/twist_bauleitplanung/MapServer"
        got = {"bplan": _arcgis_by_ids(f"{tw}/1", MAPSOL_FIELDS),
               "satzung": _arcgis_by_ids(f"{tw}/5", MAPSOL_FIELDS)}
        path.write_text(json.dumps(got, ensure_ascii=False))
        print("  twist:", {k: len(v["features"]) for k, v in got.items()})
    dest = out / "papenburg"
    if not (resume and dest.exists() and any(dest.iterdir())):
        dest.mkdir(parents=True, exist_ok=True)
        for typ in ("ms:BPlan", "ms:Aenderungen", "ms:Aufstellung"):
            params = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
                      "TYPENAMES": typ}
            body = fetch(PAPENBURG_WFS + "?" + urllib.parse.urlencode(params))
            (dest / f"{typ.split(':')[1]}.gml").write_bytes(body)
            print(f"  papenburg {typ}: {body.count(b'<wfs:member>')}")


def dl_ni_districts(out: Path, resume: bool) -> None:
    for name, layers in NI_DISTRICTS.items():
        path = out / f"{name}.json"
        if resume and path.exists():
            continue
        got: dict = {}
        for url, fields, kind in layers:
            if fields == "*":  # Nienburg: list fields explicitly from layer info, minus contacts
                info = json.loads(fetch(url + "?f=json"))
                bad = re.compile(r"(?i)sachbearb|telefon|e_?mail|individual|kontakt|adresse|phone")
                fields = ",".join(f["name"] for f in info.get("fields") or []
                                  if f.get("type") != "esriFieldTypeGeometry" and not bad.search(f["name"]))
            res = _arcgis_by_ids(url, fields)
            got.setdefault(kind, {"fields": res["fields"], "features": []})
            got[kind]["features"] += res["features"]
        path.write_text(json.dumps(got, ensure_ascii=False))
        print(f"  {name}:", {k: len(v["features"]) for k, v in got.items()})


def dl_govconnect(out: Path, resume: bool) -> None:
    """Every municipal B-Plan/Satzungen collection on GovConnect (KDO
    hale»connect, dl-de/zero-2.0), enumerated from its public CSW (series
    records). Per collection one format, by preference: KDO 'originär'
    (ogr:kdo_planung, CSV — the GeoJSON is truncated; Sachbearbeiter/
    Telefon/EMail columns are dropped before writing), XPlanung BP_Plan
    (GeoJSON), INSPIRE PLU SpatialPlan (GeoJSON). F-Pläne and test series
    are skipped. Duplicates of sources loaded elsewhere are removed at
    ingest by geometry."""
    import csv
    import io
    dest = out / "govconnect"
    dest.mkdir(parents=True, exist_ok=True)
    recs, start = [], 1
    while True:
        params = {"service": "CSW", "version": "2.0.2", "request": "GetRecords",
                  "typeNames": "csw:Record", "resultType": "results", "elementSetName": "full",
                  "maxRecords": "50", "startPosition": str(start),
                  "constraintLanguage": "CQL_TEXT", "constraint_language_version": "1.1.0",
                  "constraint": "dc:type = 'series'"}
        x = fetch(GOVCONNECT_CSW + "?" + urllib.parse.urlencode(params)).decode("utf-8", "replace")
        page = re.findall(r"<csw:Record>(.*?)</csw:Record>", x, re.S)
        for r in page:
            t = re.search(r"<dc:title>(.*?)</dc:title>", r, re.S)
            w = re.findall(r'scheme="OGC:WFS">([^<]*)', r)
            if t and w:
                import html as htmllib
                recs.append((htmllib.unescape(t.group(1)).strip(), w[0].split("?")[0]))
        m = re.search(r'nextRecord="(\d+)"', x)
        if not page or not m or m.group(1) == "0":
            break
        start = int(m.group(1))
    groups: dict = {}
    for title, url in recs:
        if re.search(r"Flächennutzungsplan|Testreihe|Datensatz-Titel", title):
            continue
        if not re.search(r"Bebauungspl|BPläne|Satzungen", title):
            continue
        stem = re.split(r"\s+-\s+|\s+nach\s+|\s+in\s+(?:INSPIRE|XPlan)", title)[0].strip()
        stem = re.sub(r"\s*\(Datensatzreihe\)\s*$", "", stem)
        groups.setdefault(stem, []).append((title, url))
    print(f"  govconnect: {len(recs)} series, {len(groups)} B-Plan/Satzungen collections")
    pref = {"ogr:kdo_planung": 0, "xplan:BP_Plan": 1, "plu:SpatialPlan": 2}
    for stem, cands in sorted(groups.items()):
        key = re.sub(r"[^A-Za-z0-9]+", "_", stem).strip("_")[:80]
        path = dest / f"{key}.json"
        if resume and path.exists():
            continue
        best = None
        for title, url in cands:
            try:
                caps = fetch(url + "?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities",
                             retries=2).decode("utf-8", "replace")
            except SystemExit:
                continue
            # <Name xmlns:xplan="…">xplan:BP_Plan</Name> — attributes on the tag
            names = set(re.findall(r"<(?:wfs:)?Name(?:\s[^>]*)?>([^<]+)</(?:wfs:)?Name>", caps))
            for typ in names & pref.keys():
                if best is None or pref[typ] < pref[best[2]]:
                    best = (title, url, typ)
        if best is None:
            print(f"    {stem}: no usable typename")
            continue
        title, url, typ = best
        base = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature", "TYPENAMES": typ}
        if typ == "ogr:kdo_planung":
            raw = fetch(url + "?" + urllib.parse.urlencode({**base, "OUTPUTFORMAT": "text/csv"}))
            rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig", "replace"))))
            drop = {"sachbearbeiter", "telefon", "email", "e_mail", "ansprechpartner"}
            rows = [{k: v for k, v in r.items() if k and k.lower() not in drop} for r in rows]
            payload = {"title": title, "url": url, "typename": typ, "rows": rows}
            n = len(rows)
        else:
            feats, st = [], 0
            while True:
                params = {**base, "OUTPUTFORMAT": "application/geo+json", "COUNT": "1000",
                          "STARTINDEX": str(st)}
                try:
                    got = json.loads(fetch(url + "?" + urllib.parse.urlencode(params), retries=2))
                except (SystemExit, ValueError) as e:
                    print(f"    {stem}: {typ} failed ({str(e)[:80]})")
                    feats = None
                    break
                batch = got.get("features") or []
                feats += batch
                if len(batch) < 1000:
                    break
                st += 1000
            if feats is None:
                continue
            payload = {"title": title, "url": url, "typename": typ, "features": feats}
            n = len(feats)
        path.write_text(json.dumps(payload, ensure_ascii=False))
        print(f"    {stem}: {typ} {n}")


def dl_lklg(out: Path, resume: bool) -> None:
    """Landkreis Lüneburg member municipalities: raw WFS GML per layer
    (EPSG:25832), paged; parsed at ingest."""
    dest = out / "lklg"
    if resume and dest.exists() and any(dest.iterdir()):
        return
    dest.mkdir(parents=True, exist_ok=True)
    caps = fetch(LKLG_OWS + "?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetCapabilities").decode(
        "utf-8", "replace")
    names = re.findall(r"<(?:wfs:)?Name>(ms:[^<]+)</(?:wfs:)?Name>", caps)
    for typ in names:
        start, page = 0, 0
        while True:
            params = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
                      "TYPENAMES": typ, "COUNT": "500", "STARTINDEX": str(start)}
            body = fetch(LKLG_OWS + "?" + urllib.parse.urlencode(params))
            n = body.count(b"<wfs:member>")
            (dest / f"{typ.split(':', 1)[1]}_{page}.gml").write_bytes(body)
            if n < 500:
                break
            start += 500
            page += 1
        print(f"  lklg {typ}: {start + n}")


def dl_cities_ni(out: Path, resume: bool) -> None:
    """Hildesheim (INSPIRE PLU WFS, dl-de/by-2.0) and Braunschweig (FRISBI
    'Bebauungsplanauskunft' ArcGIS MapServer). Braunschweig's /query returns
    no geometry, so polygons come from the layer's `find` operation, run once
    per digit (contains) and deduplicated by OBJECTID."""
    for typ in ("SpatialPlan", "OfficialDocumentation"):
        path = out / f"hildesheim_{typ}.json"
        if resume and path.exists():
            continue
        feats, start = [], 0
        while True:
            params = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
                      "TYPENAMES": f"plu:{typ}", "COUNT": "1000", "STARTINDEX": str(start),
                      "SRSNAME": "EPSG:4326", "OUTPUTFORMAT": "application/geo+json"}
            got = json.loads(fetch(HILDESHEIM_WFS + "?" + urllib.parse.urlencode(params)))
            batch = got.get("features") or []
            feats += batch
            if len(batch) < 1000:
                break
            start += 1000
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats}))
        print(f"  hildesheim {typ}: {len(feats)}")
    path = out / "braunschweig_find.json"
    if not (resume and path.exists()):
        by_oid: dict = {}
        for digit in "0123456789":
            params = {"searchText": digit, "contains": "true", "layers": "0",
                      "searchFields": "BPLAN_NAME", "returnGeometry": "true",
                      "sr": "4326", "f": "json"}
            got = json.loads(fetch(BRAUNSCHWEIG_MS + "/find?" + urllib.parse.urlencode(params)))
            for r in got.get("results") or []:
                oid = (r.get("attributes") or {}).get("OBJECTID")
                if oid is not None:
                    by_oid[str(oid)] = {"attributes": r["attributes"],
                                        "geometry": r.get("geometry")}
            print(f"  braunschweig find '{digit}': {len(got.get('results') or [])} (unique {len(by_oid)})")
            time.sleep(0.5)
        path.write_text(json.dumps(list(by_oid.values()), ensure_ascii=False))
    # Attribute-only query: raw field values (find returns decoded labels).
    path = out / "braunschweig_attrs.json"
    if not (resume and path.exists()):
        rows, offset = [], 0
        while True:
            params = {"where": "1=1", "outFields": "OBJECTID,BPLAN_NAME,PLANART,DOKUMENT9,"
                      "DOKUMENT10,DOKUMENT11,DOKUMENT12", "returnGeometry": "false",
                      "f": "json", "resultOffset": str(offset), "resultRecordCount": "1000",
                      "orderByFields": "OBJECTID"}
            got = json.loads(fetch(BRAUNSCHWEIG_MS + "/0/query?" + urllib.parse.urlencode(params)))
            batch = [f["attributes"] for f in got.get("features") or []]
            rows += batch
            if len(batch) < 1000:
                break
            offset += 1000
        path.write_text(json.dumps(rows, ensure_ascii=False))
        print(f"  braunschweig attributes: {len(rows)}")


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
    for name, host in REGION_NOLIS.items():
        path = out / f"{name}_nolis.json"
        if resume and path.exists():
            continue
        body = json.loads(fetch(f"{host}/rest/search/features?"
                                + urllib.parse.urlencode({"category": NOLIS_BPLAN_CATEGORY})))
        recs = body if isinstance(body, list) else (body.get("features") or body.get("results")
                                                    or body.get("items") or [])
        keep = []
        for r in recs:  # plan facts only; nothing else is written to disk
            props = r.get("properties") or {}
            files = (r.get("attachments") or {}).get("files") or []
            keep.append({
                "reference": r.get("reference"), "name": r.get("name"), "sort": r.get("sort"),
                "categories": r.get("categories"), "link": r.get("link"),
                "ags": (((r.get("location") or {}).get("_code") or {}).get("_ags")
                        or r.get("_ags")),
                "number": (props.get("texts") or {}).get("number"),
                "files": [{"uri": f.get("uri"), "description": f.get("description")}
                          for f in files if isinstance(f, dict)],
                "scope_uri": (((props.get("bplan") or {}).get("documents") or {})
                              .get("scope") or {}).get("uri"),
                "geo": r.get("geo"),
            })
        path.write_text(json.dumps(keep, ensure_ascii=False))
        print(f"  {name} (NOLIS): {len(keep)}")
    for name, (base, owner) in REGION_NOLIS_OLD.items():
        dl_nolis_old(out, name, base, owner, resume)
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
            if "error" in got:  # ArcGIS reports failures as 200 + error body
                raise SystemExit(f"{name}: {got['error']}")
            batch = got.get("features") or []
            feats += batch
            if len(batch) < 500:
                break
            offset += 500
            time.sleep(0.5)
        path.write_text(json.dumps({"type": "FeatureCollection", "features": feats}))
        print(f"  {name}: {len(feats)}")


# ---------- Hessen (06): municipal / Kreis / Regionalverband services ----------
# key: list of (kind, protocol, url, layer-or-typename, extra). ArcGIS layers are
# fetched with an explicit field list = all fields minus contact/personal ones.
HE_SOURCES = {
    "frankfurt": [("bplan", "wfs", "https://planas.frankfurt.de/wms/bebauungsplaene_geltungsbereiche",
                   "bplan_rv", {"version": "1.1.0", "fmt": "application/vnd.geo+json", "crs": None}),
                  ("bplan", "wfs", "https://planas.frankfurt.de/wms/bebauungsplaene_geltungsbereiche",
                   "bplan_iv", {"version": "1.1.0", "fmt": "application/vnd.geo+json", "crs": None})],
    "wiesbaden": [("bplan", "wfs", "https://geodata.o-sp.de/service/wiesbaden.cgi", "ms:bebauungsplaene",
                   {"version": "2.0.0", "fmt": "application/json; subtype=geojson", "crs": "EPSG:25832"})],
    "darmstadt": [("bplan", "wfs", "https://geowebdienste.darmstadt.de/geoserver/DA-Planen/wfs",
                   "DA-Planen:v_bebauungsplaene_25832_poly",
                   {"version": "1.1.0", "fmt": "application/json", "crs": "native:EPSG:25832"})],
    "wetterau": [("bplan", "arcgis", "https://gis.wetterau.de/arcgis/rest/services/WKBPlan_WMS/MapServer/0", None, {})],
    "rodgau": [("bplan", "wfs", "https://web.geoas.de/cgi-bin/mapserv?map=%2Fvar%2Fmapserver%2Frodgau%2Finspire_b_plaene.map",
                "ms:planung_polygon", {"version": "1.1.0", "fmt": "application/json; subtype=geojson",
                                       "crs": "EPSG:25832"})],
    "kassel": [("bplan", "arcgis", "https://geoportal.kassel.de/arcgis/rest/services/Service_Daten/B_Plan/MapServer/3", None, {}),
               ("verfahren", "arcgis", "https://geoportal.kassel.de/arcgis/rest/services/Service_Daten/B_Plan/MapServer/6", None, {}),
               ("lk", "arcgis", "https://geoportal.kassel.de/arcgis/rest/services/Service_Daten/B_Plan/MapServer/4", None, {})],
    "rvfrm": [("bplan", "arcgis", "https://mapservice.region-frankfurt.de/arcgis/rest/services/Regionalverband/bauleitplanung/MapServer/0", None, {})],
    "giessen": [("bplan", "arcgis", "https://geoportal.giessen.de/server/rest/services/Wohnen__Planen__Bauen/MapServer/0", None, {})],
    "hanau": [("bplan", "arcgis", "https://services-eu1.arcgis.com/rmToZKYeHLNlccND/arcgis/rest/services/Geltungsbereich_B_Pl%C3%A4ne/FeatureServer/0", None, {})],
    "fulda": [("bplan", "arcgis", "https://services8.arcgis.com/8d5VTv2Ee65ZO5iN/arcgis/rest/services/Bebauungsplaene_stadt_Fulda/FeatureServer/0", None, {})],
    "herborn": [("bplan", "arcgis", "https://services6.arcgis.com/ykiygqUgHdSnrUoV/arcgis/rest/services/Herborn_BPlaene_online_oeffentlich/FeatureServer/0", None, {})],
    "asslar": [("bplan", "arcgis", "https://services6.arcgis.com/FkVwCFumwEv7VEEE/arcgis/rest/services/BPlan_Ansicht_oeffentlich/FeatureServer/0", None, {})],
    "huettenberg": [("bplan", "arcgis", "https://services.arcgis.com/Yh5OfDWz3A0OXaqp/arcgis/rest/services/BPl%C3%A4ne_H%C3%BCttenberg_Ansicht/FeatureServer/0", None, {})],
    "sinn": [("bplan", "arcgis", "https://services3.arcgis.com/awP5pPCAcolL5brd/arcgis/rest/services/Sinn_BPlan_Geltungsbereiche_Sicht/FeatureServer/0", None, {})],
    "eschenburg": [("bplan", "arcgis", "https://services3.arcgis.com/Osi9bGvGUE8fVz8e/arcgis/rest/services/B_Plaene_AGOL_Sichtlayer/FeatureServer/0", None, {})],
    "schoeffengrund": [("bplan", "arcgis", "https://services6.arcgis.com/xbPhqb95atvHw2Sl/arcgis/rest/services/geltungsbereiche_schoeffengrund_oeffentlich/FeatureServer/0", None, {})],
    "gernsheim": [("bplan", "arcgis", "https://services7.arcgis.com/mQ7t4CLkwvDJubge/arcgis/rest/services/Geltungsbereiche/FeatureServer/0", None, {})],
    "stadtallendorf": [("bplan", "arcgis", "https://services5.arcgis.com/jWrw5wU9X76fDsSP/arcgis/rest/services/BPlaene_Online_Stadtallendorf_%C3%B6ffentlich/FeatureServer/0", None, {})],
}
_PERSONAL = re.compile(r"(?i)sachbearb|telefon|e_?mail|individual|kontakt|adresse|phone|person|"
                       r"^asp_|ansprech|bearbeiter|creator|editor|created_user|last_edited_user")


def _wfs_json_all(url: str, typename: str, version: str, fmt: str, crs: str | None) -> list:
    sep = "&" if "?" in url else "?"
    feats, start = [], 0
    while True:
        params = {"SERVICE": "WFS", "VERSION": version, "REQUEST": "GetFeature",
                  ("TYPENAMES" if version.startswith("2") else "TYPENAME"): typename,
                  "OUTPUTFORMAT": fmt,
                  ("COUNT" if version.startswith("2") else "MAXFEATURES"): "1000"}
        if start:  # some WFS 1.1.0 servers reject STARTINDEX outright
            params["STARTINDEX"] = str(start)
        if crs and not crs.startswith("native:"):
            params["SRSNAME"] = crs
        got = json.loads(fetch(url + sep + urllib.parse.urlencode(params)))
        batch = got.get("features") or []
        feats += batch
        if len(batch) < 1000:
            return feats
        start += 1000


# GML WFS services (Geoportal Hessen registry): Landkreis Fulda GeoServer,
# GDI-Südhessen deegree "Kommunale Boden- und Raumplanung" (ft1:Planung),
# and the per-Gemeinde services of Nordhessen, Vogelsberg and
# Marburg-Biedenkopf (he_bplan_wfs.txt).
HE_GDI_SUED = {  # id: hale namespace flavour
    "org.20.aab6a228-f01d-475b-b58d-a091bb6c3265": "gpkg",  # Kreis Bergstraße
    "org.11.b749c494-5ea4-4edb-9551-3f34fe245119": "gpkg",  # Hochtaunuskreis
    "org.45.bd7db733-0b0c-4eea-8e18-f68bc6e2ec43": "shp",   # Rheingau-Taunus
    "org.48.9eb0070a-2cbc-4fc5-a162-9b435248face": "shp",   # Limburg-Weilburg
    "org.4.15109c6b-ec98-4ab8-818a-418aa659eebc": "gpkg",   # Kreis Groß-Gerau
    "org.5.6996260f-4741-4b30-be09-cf8e11d0f8f9": "shp",    # Odenwaldkreis
    "org.59.5e174c7e-0b46-44d5-b47e-f7ff16e325fb": "gpkg",  # Hanau
    "org.43.16121bc2-1ce5-4185-8738-2b4b7a881f67": "shp",   # Hofheim
    "org.66.46d3e4a2-db90-4673-ba1d-2a3ffd10ad97": "shp",   # Hochheim
    "org.31.d0dea01a-0f0a-47de-8c76-633e568564fc": "shp",   # Rüsselsheim
    "org.49.5e820b4f-d7bf-4654-98ca-b40b834cb9f1": "shp",   # Dietzenbach
    "org.55.a6352674-01f9-42d4-a665-fb53fe45cc0f": "shp",   # Maintal
    "org.28.d74b2234-287c-4838-8a52-4700639eed46": "shp",   # Eppertshausen
    "org.29.997ef096-b9eb-496e-ae16-e3667d1da787": "shp",   # Roßdorf
    "org.39.b1617d49-b70e-4c49-8852-f990a1de3ffe": "shp",   # Ober-Ramstadt
    "org.44.32254d78-57f0-4479-b317-2854edd3db57": "shp",   # Modautal
    "org.56.858e0b74-e7b9-4b22-819e-aeeca1370b3d": "shp",   # Münster
    "org.57.19f6936c-0db1-4a8b-bf6b-eaa5ef33a2d2": "shp",   # Otzberg
    "org.46.da74d36f-ed2b-4c84-8a75-241720e2790b": "shp",   # Bad Nauheim
}


def _wfs_gml(dest: Path, key: str, url: str, version: str, typename: str | None,
             extra: dict | None = None, crs: str = "EPSG:25832", page: int = 1000) -> int:
    """Download a WFS feature type as raw GML pages, requesting only
    non-personal properties (from DescribeFeatureType). Returns features."""
    extra = extra or {}
    sep = "&" if "?" in url else "?"
    v2 = version.startswith("2")
    if typename is None:
        caps = fetch(url + sep + urllib.parse.urlencode(
            {"SERVICE": "WFS", "VERSION": version, "REQUEST": "GetCapabilities", **extra}),
            retries=2).decode("utf-8", "replace")
        names = re.findall(r"<(?:wfs:)?Name(?:\s[^>]*)?>([^<]+)</(?:wfs:)?Name>", caps)
        names = [n for n in names if re.search(r"(?i)bplan|bplaene|bebauung|bauleit|planung", n)] or names
        if not names:
            return 0
        typename = names[0]
    dft = fetch(url + sep + urllib.parse.urlencode(
        {"SERVICE": "WFS", "VERSION": version, "REQUEST": "DescribeFeatureType",
         ("TYPENAMES" if v2 else "TYPENAME"): typename, **extra}), retries=2).decode("utf-8", "replace")
    props = [n for n in re.findall(r'<(?:xsd?:)?element[^>]*\sname="([^"]+)"', dft)
             if n != typename.split(":")[-1] and not _PERSONAL.search(n)]
    prefix = typename.split(":")[0] + ":" if ":" in typename else ""
    n_total, start, i = 0, 0, 0
    while True:
        params = {"SERVICE": "WFS", "VERSION": version, "REQUEST": "GetFeature",
                  ("TYPENAMES" if v2 else "TYPENAME"): typename, "SRSNAME": crs,
                  ("COUNT" if v2 else "MAXFEATURES"): str(page), "STARTINDEX": str(start), **extra}
        if props:
            params["PROPERTYNAME"] = ",".join(prefix + p for p in props)
        body = fetch(url + sep + urllib.parse.urlencode(params), timeout=300, retries=3)
        n = len(re.findall(rb"<(?:wfs:)?member>|<gml:featureMember>|<wfs:member\s", body))
        (dest / f"{key}_{i}.gml").write_bytes(body)
        n_total += n
        if n < page:
            return n_total
        start += page
        i += 1


def dl_he_gml(out: Path, resume: bool) -> None:
    dest = out / "gml"
    if resume and dest.exists() and any(dest.iterdir()):
        return
    dest.mkdir(parents=True, exist_ok=True)
    jobs = [("lkfulda", "https://gmsck09.kc-systemhaus.de/geoserver/BPLKFD/wfs", "2.0.0",
             "BPLKFD:BP_LKFD", {})]
    for sid, flavour in HE_GDI_SUED.items():
        jobs.append((f"gdisued_{sid.split('.')[1]}_{sid.split('.')[2][:8]}",
                     f"https://www.gdi-inspireumsetzer.de/ows/services/{sid}_wfs", "2.0.0",
                     "ft1:Planung", {"NAMESPACES": f"xmlns(ft1,http://www.esdi-humboldt.eu/hale/{flavour})"}))
    for url in (Path(__file__).parent / "he_bplan_wfs.txt").read_text().split():
        host = url.split("/")[2]
        key = re.sub(r"[^A-Za-z0-9]+", "_", url.split("/", 3)[3])[-60:]
        if "marburg-biedenkopf" in host:
            jobs.append((f"mabi_{key}", url, "2.0.0", "mabi:bauleitplanung", {}))
        else:
            tag = "vb" if "vogelsberg" in host else "nh"
            jobs.append((f"{tag}_{key}", url, "1.1.0", None, {}))
    for key, url, version, typ, extra in jobs:
        try:
            n = _wfs_gml(dest, key, url, version, typ, extra)
            print(f"  {key}: {n}")
        except SystemExit as e:
            print(f"  {key}: FAILED {str(e)[:120]}")


def dl_he(out: Path, resume: bool) -> None:
    out.mkdir(parents=True, exist_ok=True)
    dl_he_gml(out, resume)
    for name, layers in HE_SOURCES.items():
        path = out / f"{name}.json"
        if resume and path.exists():
            continue
        got: dict = {}
        try:
            for kind, proto, url, typ, extra in layers:
                if proto == "arcgis":
                    info = json.loads(fetch(url + "?f=json", retries=3))
                    fields = ",".join(f["name"] for f in info.get("fields") or []
                                      if f.get("type") not in ("esriFieldTypeGeometry", "esriFieldTypeBlob")
                                      and not _PERSONAL.search(f["name"]))
                    res = _arcgis_by_ids(url, fields)
                    got.setdefault(kind, {"fields": res["fields"], "crs": "EPSG:4326", "features": []})
                    got[kind]["features"] += res["features"]
                else:
                    feats = _wfs_json_all(url, typ, extra["version"], extra["fmt"], extra["crs"])
                    for f in feats:  # drop personal properties
                        f["properties"] = {k: v for k, v in (f.get("properties") or {}).items()
                                           if not _PERSONAL.search(k)}
                    got.setdefault(kind, {"fields": [], "features": [],
                                          "crs": (extra["crs"] or "EPSG:4326").replace("native:", "")})
                    got[kind]["features"] += feats
        except (SystemExit, ValueError) as e:
            print(f"  {name}: FAILED {str(e)[:160]}")
            continue
        path.write_text(json.dumps(got, ensure_ascii=False))
        print(f"  {name}:", {k: len(v["features"]) for k, v in got.items()})


DOWNLOADERS = {
    "03": dl_ni,
    "06": dl_he,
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
