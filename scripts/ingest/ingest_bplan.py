#!/usr/bin/env python3
"""Bauleitplan (zoning) ingest — Layers 1+2 of the zoning strategy.

One reader per source, all writing the same outputs:

  out/sql-bplan-<land>/bplan_*.sql      -> DB_NAME=onesense-zoning ./load_d1.sh remote out/sql-bplan-<land>
  out/r2/geo/bplan/<land>/...           -> upload_r2.py (plan + zone geometries)
  out/tiles/bplan_<land>.ndjson         -> tippecanoe -> bplan_v1.pmtiles

Layer 1 ("content"): XPlanung vector plans with Festsetzungen — every
BP_BaugebietsTeilFlaeche becomes a bplan_zones row (Art der baulichen
Nutzung, GRZ, GFZ, Vollgeschosse).
Layer 2 ("boundary"): every obtainable plan's Geltungsbereich with name,
status and link — rows in bplan_plans only.

Readers are per-Land; sources and licenses are documented in
docs/zoning-inventory.md. Download steps live in download_bplan.py.

Usage:  python3 ingest_bplan.py --land 02
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import urllib.parse
from datetime import datetime
from pathlib import Path

from common import NdjsonWriter, SqlChunkWriter, round_coords, write_geojson

PLAN_COLUMNS = [
    "plan_id", "land", "name", "municipality", "plan_type", "status",
    "stichtag", "level", "link", "source",
    "minx", "miny", "maxx", "maxy", "geometry_key",
]
ZONE_COLUMNS = [
    "zone_id", "plan_id", "land", "art_der_nutzung", "allg_nutzung",
    "grz", "gfz", "max_floors",
    "minx", "miny", "maxx", "maxy", "geometry_key",
]

# XPlanung enumeration codes (XPlanGML 4.x-6.x, unchanged across versions
# for these values). Only codes we can name are mapped — unknown codes keep
# their number so nothing is invented.
ALLG_NUTZUNG = {
    "1000": "Wohnbaufläche",
    "2000": "Gemischte Baufläche",
    "3000": "Gewerbliche Baufläche",
    "4000": "Sonderbaufläche",
    "9999": "Sonstiges",
}
BESONDERE_NUTZUNG = {
    "1000": "WS",   # Kleinsiedlungsgebiet
    "1100": "WR",   # Reines Wohngebiet
    "1200": "WA",   # Allgemeines Wohngebiet
    "1300": "WB",   # Besonderes Wohngebiet
    "1400": "MD",   # Dorfgebiet
    "1450": "MDW",  # Dörfliches Wohngebiet (XPlanung 6)
    "1500": "MI",   # Mischgebiet
    "1550": "MU",   # Urbanes Gebiet
    "1600": "MK",   # Kerngebiet
    "1700": "GE",   # Gewerbegebiet
    "1800": "GI",   # Industriegebiet
    "2000": "SO",   # Sondergebiet Erholung
    "2100": "SO",   # Sondergebiet sonstiges
    "3000": "SO",   # Wochenendhausgebiet
    "4000": "SO",   # Sondergebiet (allgemein, XPlan 3)
}
RECHTSSTAND_BP = {
    "1000": "Aufstellungsbeschluss",
    "2000": "Entwurf",
    "2100": "Frühzeitige Beteiligung",
    "2200": "Entwurfsbeschluss",
    "2300": "Öffentliche Auslegung",
    "2400": "Entwurf (Beteiligung)",
    "3000": "Satzung",
    "3100": "Inkraftgetreten (anhängig)",
    "4000": "Inkraftgetreten",
    "4500": "Teilweise untergegangen",
    "5000": "Untergegangen",
    "50000": "Aufgehoben",
    "50001": "Außer Kraft",
}


def iso_date(value) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    for fmt in ("%Y-%m-%d", "%d.%m.%Y", "%Y%m%d"):
        try:
            return datetime.strptime(text[:10], fmt).date().isoformat()
        except ValueError:
            continue
    return text or None


class Out:
    """Writes bplan_plans + bplan_zones SQL chunks, R2 geometries and the
    tile NDJSON. Plan ids must be stable across re-runs (INSERT OR REPLACE)."""

    def __init__(self, land: str, out: Path):
        self.land = land
        self.out = out
        # 50 rows/statement: plan rows carry long document URLs, and D1 rejects
        # statements over 100 KB (SQLITE_TOOBIG) — 200 rows overflowed for ST.
        self.plans = SqlChunkWriter(out / f"sql-bplan-{land}", "bplan_plans",
                                    "bplan_plans", PLAN_COLUMNS, rows_per_stmt=50)
        self.zones = SqlChunkWriter(out / f"sql-bplan-{land}", "bplan_zones",
                                    "bplan_zones", ZONE_COLUMNS)
        self.tiles = NdjsonWriter(out / "tiles" / f"bplan_{land}.ndjson")
        self.plan_count = 0
        self.zone_count = 0
        self.skipped = 0
        self._seen_plans: set[str] = set()

    def plan_id_for(self, source_id: str) -> str:
        """Stable, filesystem-safe plan id: <land>-<cleaned source id>."""
        cleaned = re.sub(r"\W+", "-", f"{self.land}-{source_id}").strip("-")
        if len(cleaned) > 120:  # some GML ids are URLs — hash the tail
            cleaned = cleaned[:88] + "-" + hashlib.sha1(cleaned.encode()).hexdigest()[:16]
        return cleaned

    def add_plan(self, source_id: str, geom_4326, *, name=None, municipality=None,
                 plan_type="BP", status=None, stichtag=None, level="boundary",
                 link=None, source=None) -> str | None:
        """One plan (Layer 2 row). Returns the plan_id, or None when skipped."""
        if geom_4326 is not None and geom_4326.geom_type == "GeometryCollection":
            from shapely.ops import unary_union
            polys = [g for g in geom_4326.geoms if g.geom_type in ("Polygon", "MultiPolygon")]
            geom_4326 = unary_union(polys) if polys else None  # lines/points alone: no outline
        if geom_4326 is None or geom_4326.is_empty:
            self.skipped += 1  # no shape: never guess
            return None
        plan_id = self.plan_id_for(source_id)
        if plan_id in self._seen_plans:
            return plan_id
        self._seen_plans.add(plan_id)
        minx, miny, maxx, maxy = geom_4326.bounds
        geom_key = f"geo/bplan/{self.land}/{plan_id}.json"
        geometry = round_coords(geom_4326.__geo_interface__, 6)
        self.plans.add([
            plan_id, self.land, name, municipality, plan_type, status,
            iso_date(stichtag), level, link, source,
            round(minx, 7), round(miny, 7), round(maxx, 7), round(maxy, 7),
            geom_key,
        ])
        write_geojson(self.out / "r2" / geom_key,
                      {"type": "Feature", "properties": {"plan_id": plan_id},
                       "geometry": geometry})
        self.tiles.add({"id": plan_id, "name": name, "t": plan_type, "lv": level},
                       geometry)
        self.plan_count += 1
        return plan_id

    def add_zone(self, plan_id: str, source_id: str, geom_4326, *,
                 art=None, allg=None, grz=None, gfz=None, max_floors=None) -> None:
        """One Baugebiets-Teilfläche (Layer 1 row)."""
        if geom_4326 is None or geom_4326.is_empty:
            self.skipped += 1
            return
        zone_id = f"{plan_id}-z{hashlib.sha1(str(source_id).encode()).hexdigest()[:12]}"
        minx, miny, maxx, maxy = geom_4326.bounds
        geom_key = f"geo/bplan/{self.land}/zones/{zone_id}.json"
        self.zones.add([
            zone_id, plan_id, self.land, art, allg, grz, gfz, max_floors,
            round(minx, 7), round(miny, 7), round(maxx, 7), round(maxy, 7),
            geom_key,
        ])
        write_geojson(self.out / "r2" / geom_key,
                      {"type": "Feature", "properties": {"zone_id": zone_id},
                       "geometry": round_coords(geom_4326.__geo_interface__, 6)})
        self.zone_count += 1

    def close(self) -> None:
        p = self.plans.close()
        z = self.zones.close()
        self.tiles.close()
        print(f"Done ({self.land}): {self.plan_count} plans, {self.zone_count} zones "
              f"-> {p}+{z} SQL file(s)"
              + (f", {self.skipped} skipped (no geometry)" if self.skipped else ""))


def transformer(src_epsg: int):
    from pyproj import Transformer
    from shapely.ops import transform

    tf = Transformer.from_crs(src_epsg, 4326, always_xy=True)
    return lambda g: transform(tf.transform, g)


# ---------- XPlanGML parsing (lxml, namespace-agnostic) ----------

def local(tag) -> str:
    return str(tag).rsplit("}", 1)[-1]


def gml_rings(el) -> list[list[tuple[float, float]]]:
    """All linear rings below `el` (posList/poslist with 2D coordinates).
    Curve segments (arcs) are not interpolated — plans using them lose that
    ring and are counted, never silently bent into straight lines."""
    rings = []
    for n in el.iter():
        if local(n.tag) in ("posList", "poslist") and n.text:
            v = [float(x) for x in n.text.split()]
            dim = int(n.get("srsDimension") or 2)
            pts = list(zip(v[0::dim], v[1::dim]))
            if len(pts) >= 4:
                rings.append(pts)
    return rings


def gml_geometry(el):
    """Shapely geometry from the first gml geometry below `el` (Polygon /
    MultiSurface). Exterior = first ring of each Polygon element."""
    from shapely.geometry import MultiPolygon, Polygon

    polys = []
    for n in el.iter():
        if local(n.tag) in ("Polygon", "PolygonPatch"):
            exterior = None
            interiors = []
            for part in n:
                name = local(part.tag)
                rings = gml_rings(part)
                if not rings:
                    continue
                if name == "exterior" and exterior is None:
                    exterior = rings[0]
                elif name == "interior":
                    interiors.extend(rings)
            if exterior:
                polys.append(Polygon(exterior, interiors))
    if not polys:
        # Fallback: flat geometry (some services serve plain rings).
        rings = gml_rings(el)
        if rings:
            polys = [Polygon(rings[0], rings[1:])]
    if not polys:
        return None
    try:
        geom = MultiPolygon(polys) if len(polys) > 1 else polys[0]
        return geom if geom.is_valid else geom.buffer(0)
    except Exception:
        return None


def first_text(el, names: set[str]) -> str | None:
    for n in el.iter():
        if local(n.tag) in names and n.text and n.text.strip():
            return n.text.strip()
    return None


def own_text(el, names: set[str]) -> str | None:
    """Direct-child property text (avoids picking grandchild properties of
    nested features)."""
    for n in el:
        if local(n.tag) in names and n.text and n.text.strip():
            return n.text.strip()
    return None


def parse_number(value) -> float | None:
    if value is None:
        return None
    text = str(value).strip().replace(",", ".")
    try:
        return float(text)
    except ValueError:
        return None


def doc_link(plan_el) -> str | None:
    """First document URL from the plan's externeReferenz (PDF preferred)."""
    urls = []
    for n in plan_el.iter():
        if local(n.tag) in ("referenzURL", "georefURL") and n.text and \
                n.text.strip().startswith("http"):
            urls.append(n.text.strip())
    for u in urls:
        if u.lower().endswith(".pdf"):
            return u
    return urls[0] if urls else None


PLAN_TAGS = {"BP_Plan": "BP", "FP_Plan": "FP", "SO_Plan": "SO"}


def parse_xplan_gml(path: Path, out: Out, *, to4326, source: str,
                    link_for=doc_link, default_muni=None) -> None:
    """One XPlanGML file: BP_Plan/FP_Plan/SO_Plan -> plan rows (level
    'content' when the file carries Baugebiets-Teilflächen for the plan,
    else 'boundary'), each BP_BaugebietsTeilFlaeche -> zone row.

    `link_for(plan_el)` may return a document URL for the plan.
    """
    from lxml import etree

    tree = etree.parse(str(path))
    root = tree.getroot()

    plans = [el for el in root.iter() if local(el.tag) in PLAN_TAGS]
    zone_els = [el for el in root.iter() if local(el.tag) == "BP_BaugebietsTeilFlaeche"]
    XLINK = "{http://www.w3.org/1999/xlink}href"

    # Pass 1: collect plans (not yet emitted — their level depends on whether
    # the file carries Baugebiets-Teilflächen for them).
    pending: dict[str, dict] = {}  # plan_id -> kwargs for add_plan
    plan_by_gmlid: dict[str, str] = {}
    for el in plans:
        gml_id = next((v for k, v in el.attrib.items() if local(k) == "id"), None)
        name = own_text(el, {"name"}) or first_text(el, {"name"})
        nummer = own_text(el, {"nummer"})
        if name and nummer and nummer not in name:
            name = f"{name} ({nummer})"
        muni = first_text(el, {"gemeindeName", "ortsteilName"}) or default_muni
        rechtsstand = own_text(el, {"rechtsstand"})
        status = RECHTSSTAND_BP.get(rechtsstand or "", rechtsstand)
        stichtag = own_text(el, {"inkrafttretensDatum", "rechtsverordnungsDatum",
                                 "satzungsbeschlussDatum", "aufstellungsbeschlussDatum"})
        geltung = next((n for n in el if local(n.tag) == "raeumlicherGeltungsbereich"), el)
        geom = gml_geometry(geltung)
        if geom is None:
            out.skipped += 1
            continue
        plan_id = out.plan_id_for(gml_id or name or path.stem)
        pending[plan_id] = dict(
            source_id=gml_id or name or path.stem, geom=to4326(geom), name=name,
            municipality=muni, status=status, stichtag=stichtag,
            plan_type=PLAN_TAGS[local(el.tag)],
            link=link_for(el) if link_for else None,
        )
        if gml_id:
            plan_by_gmlid[gml_id] = plan_id

    # Pass 2: collect zones; a plan with zones is content-level.
    zones: list[dict] = []
    content: set[str] = set()
    for el in zone_els:
        gml_id = next((v for k, v in el.attrib.items() if local(k) == "id"), None)
        ref = None
        for n in el.iter():
            if local(n.tag) in ("gehoertZuPlan", "gehoertZuBereich") and XLINK in n.attrib:
                ref = n.attrib[XLINK].lstrip("#")
                break
        plan_id = plan_by_gmlid.get(ref) if ref else None
        if plan_id is None and len(plan_by_gmlid) == 1:
            plan_id = next(iter(plan_by_gmlid.values()))  # single-plan file
        if plan_id is None:
            out.skipped += 1
            continue
        geom = gml_geometry(el)
        if geom is None:
            out.skipped += 1
            continue
        allg_code = own_text(el, {"allgArtDerBaulNutzung"})
        bes_code = own_text(el, {"besondereArtDerBaulNutzung"})
        floors = own_text(el, {"Z"})
        zones.append(dict(
            plan_id=plan_id, source_id=gml_id or f"{plan_id}-{len(zones)}",
            geom=to4326(geom),
            art=BESONDERE_NUTZUNG.get(bes_code or "", bes_code),
            allg=ALLG_NUTZUNG.get(allg_code or "", allg_code),
            grz=parse_number(own_text(el, {"GRZ"})),
            gfz=parse_number(own_text(el, {"GFZ"})),
            max_floors=int(floors) if floors and floors.isdigit() else None,
        ))
        content.add(plan_id)

    # Emit: plans with their final level, then their zones.
    for plan_id, kw in pending.items():
        out.add_plan(kw["source_id"], kw["geom"], name=kw["name"],
                     municipality=kw["municipality"], plan_type=kw["plan_type"],
                     status=kw["status"], stichtag=kw["stichtag"],
                     level="content" if plan_id in content else "boundary",
                     link=kw["link"], source=source)
    for z in zones:
        out.add_zone(z["plan_id"], z["source_id"], z["geom"], art=z["art"],
                     allg=z["allg"], grz=z["grz"], gfz=z["gfz"],
                     max_floors=z["max_floors"])


# ---------- per-Land readers ----------

def geojson_features(pattern: str):
    import glob

    for path in sorted(glob.glob(pattern)):
        doc = json.load(open(path, encoding="utf-8"))
        for f in doc.get("features", []):
            yield f


def shape_of(f):
    """GeoJSON geometry -> shapely, fixing lat,lng axis order where a server
    (deegree urn:EPSG:4326) swapped it. Germany: lng 5..16, lat 47..56 —
    disjoint ranges, so the swap is detectable per feature."""
    from shapely.geometry import shape
    from shapely.ops import transform

    if not f.get("geometry"):
        return None
    g = shape(f["geometry"])
    x, y = next(iter(g.representative_point().coords))
    if 46 < x < 57 and 4 < y < 17:
        g = transform(lambda a, b, z=None: (b, a), g)
    return g


def run_be(out: Out) -> None:
    """Berlin: gdi.berlin.de WFS (dl-de/zero-2.0). Geltungsbereiche + per-plan
    scan PDF (scan_www); festgesetzt / im Verfahren / außer Kraft kept with
    their Rechtsstand. No Festsetzungen published openly (level boundary)."""
    src = "Bebauungsplanverfahren Berlin, Geoportal Berlin (dl-de/zero-2.0)"
    sets = [("b_bp_fs", None), ("a_bp_iv", "im Verfahren"), ("c_bp_ak", "außer Kraft")]
    for name, default_status in sets:
        for f in geojson_features(f"downloads/bplan_11/{name}_page_*.json"):
            p = f.get("properties") or {}
            geom = shape_of(f)
            status = p.get("bp_rechtsstand") or default_status
            out.add_plan(
                p.get("planid") or p.get("gisid") or f.get("id"),
                geom,
                name=p.get("planname"),
                municipality="Berlin",
                plan_type="BP",
                status=status,
                stichtag=p.get("festsg_am"),
                level="boundary",
                link=p.get("scan_www"),
                source=src,
            )


def run_bb(out: Out) -> None:
    """Brandenburg: PLIS GeoServer (dl-de/by-2.0, GL Berlin-Brandenburg).
    The service also carries Berlin rows — kept out here (Berlin has its own,
    richer source). No document links exist in the data."""
    src = ("Rechtswirksame Bebauungspläne, Gemeinsame Landesplanungsabteilung "
           "Berlin-Brandenburg (dl-de/by-2.0)")
    for f in geojson_features("downloads/bplan_12/bp_flaechen_page_*.json"):
        p = f.get("properties") or {}
        gemnr = str(p.get("gemnr") or "")
        if gemnr.startswith("11"):
            continue  # Berlin rows: covered by the Berlin source
        out.add_plan(
            p.get("bp_id") or f.get("id"),
            shape_of(f),
            name=p.get("bp_bez"),
            municipality=p.get("gemname"),
            plan_type="BP",
            status=p.get("bp_t_ent_g"),
            stichtag=p.get("bp_dat_bek"),
            level="boundary",
            link=None,
            source=src,
        )


def run_mv(out: Out) -> None:
    """Mecklenburg-Vorpommern: geodaten-mv.de WFS (dl-de/by-2.0). Every plan
    links to its Bauportal-MV page (scans/PDFs there)."""
    src = "Bauleitpläne M-V, Ministerium für Inneres und Bau M-V (dl-de/by-2.0)"
    for name, ptype in (("b_plan", "BP"), ("so_plan", "SO")):
        for f in geojson_features(f"downloads/bplan_13/{name}_page_*.json"):
            p = f.get("properties") or {}
            muni = None
            gem = p.get("gemeinde")
            if isinstance(gem, str):
                try:
                    gem = json.loads(gem)
                except ValueError:
                    gem = None
            if isinstance(gem, list) and gem:
                g0 = gem[0]
                muni = (g0.get("properties") or {}).get("name") if isinstance(g0, dict) else None
                if muni is None and isinstance(g0, dict):
                    muni = g0.get("name")
            name_text = p.get("anzeigename")
            nummer = p.get("nummer")
            if name_text and nummer and str(nummer) not in str(name_text):
                name_text = f"{name_text} (Nr. {nummer})"
            out.add_plan(
                p.get("gmlid") or f.get("id"),
                shape_of(f),
                name=name_text,
                municipality=muni,
                plan_type=ptype,
                status=p.get("rechtsstand_text"),
                stichtag=p.get("inkrafttretensdatum"),
                level="boundary",
                link=p.get("link"),
                source=src,
            )


def auto4326(geom):
    """Reprojects/fixes a geometry to lng,lat WGS84: EPSG:25832/25833 values
    are detected by magnitude, swapped lat,lng by Germany's disjoint ranges."""
    from shapely.ops import transform

    if geom.is_empty:
        return geom
    x, y = next(iter(geom.representative_point().coords))
    if abs(x) > 1000 or abs(y) > 1000:  # projected: TH/BW serve EPSG:25832
        return transformer(25832)(geom)
    if 46 < x < 57 and 4 < y < 17:
        return transform(lambda a, b, z=None: (b, a), geom)
    return geom


def parse_bracket(text: str | None, key: str) -> str | None:
    """'[Gemeindeschlüssel: 02000000|Gemeinde: Hamburg|…]' -> value for key."""
    if not text:
        return None
    for part in str(text).strip("[]").split("|"):
        k, _, v = part.partition(":")
        if k.strip() == key and v.strip():
            return v.strip()
    return None


# Preferred document kinds for the plan link, most authoritative first.
DOC_PREFERENCE = ["rechtsplan", "satzung", "planzeichnung", "scan", "plan"]


def syn_doc_link(text: str | None) -> str | None:
    """XPlanSyn flattens externeReferenz to '[url | Typ][url | Typ]…'. Picks
    the legally binding plan document where one is typed, else the first PDF,
    else the first URL. Never builds a URL — only returns what is published."""
    if not text:
        return None
    entries = []
    for chunk in str(text).split("]"):
        chunk = chunk.lstrip("[").strip()
        if not chunk:
            continue
        url, _, kind = chunk.partition("|")
        url = url.strip()
        if url.startswith("http"):
            entries.append((url, kind.strip().lower()))
    if not entries:
        return None
    for pref in DOC_PREFERENCE:
        for url, kind in entries:
            if kind.startswith(pref):
                return url
    for url, _ in entries:
        if url.lower().endswith(".pdf"):
            return url
    return entries[0][0]


def iter_gml_features(pattern: str, tags: set[str]):
    """Streams features with the given local names from GML pages."""
    import glob

    from lxml import etree

    for path in sorted(glob.glob(pattern)):
        ctx = etree.iterparse(path, events=("end",))
        for _, el in ctx:
            if local(el.tag) in tags:
                yield el
                el.clear(keep_tail=True)


# rechtscharakter values that are NOT binding Festsetzungen. Everything else
# is kept: "Festsetzung", the XPlanung 4.x spelling "Festsetzung BPlan", and
# "Unbekannt" — a BP_BaugebietsTeilFlaeche is a Festsetzung by object type;
# legacy plans just leave the attribute unset.
NOT_BINDING = {
    "Hinweis", "NachrichtlicheUebernahme", "Vermerk", "Kennzeichnung",
    "Darstellung",
}


def run_xplansyn(out: Out, src: str, srs_epsg: int = 25832,
                 link_for_name=None) -> None:
    """xPlanBox XPlanSynWFS Länder (HH, SH, HB, ST): BP_Plan +
    BP_BaugebietsTeilFlaeche joined via xplanMgrPlanId. Only zones with
    rechtscharakter 'Festsetzung' (or none stated) are kept."""
    to4326 = transformer(srs_epsg)
    d = f"downloads/bplan_{out.land}"

    # Pass 1: zones, grouped by xplanMgrPlanId.
    zones_by_plan: dict[str, list[dict]] = {}
    for el in iter_gml_features(f"{d}/bp_baugebiet_page_*.gml",
                                {"BP_BaugebietsTeilFlaeche"}):
        mgr = own_text(el, {"xplanMgrPlanId"})
        if not mgr:
            out.skipped += 1
            continue
        charakter = own_text(el, {"rechtscharakterWert"})
        if charakter in NOT_BINDING:
            continue  # Hinweise, nachrichtliche Übernahmen etc. are not Festsetzungen
        geom = gml_geometry(el)
        if geom is None:
            out.skipped += 1
            continue
        bes_code = own_text(el, {"besondereArtDerBaulNutzung"})
        allg = own_text(el, {"allgArtDerBaulNutzungWert"}) or \
            ALLG_NUTZUNG.get(own_text(el, {"allgArtDerBaulNutzung"}) or "")
        floors = own_text(el, {"Z"})
        zones_by_plan.setdefault(mgr, []).append(dict(
            source_id=own_text(el, {"gmlId"}) or f"{mgr}-{out.zone_count}",
            geom=to4326(geom),
            art=BESONDERE_NUTZUNG.get(bes_code or "",
                                      own_text(el, {"besondereArtDerBaulNutzungWert"})),
            allg=allg,
            grz=parse_number(own_text(el, {"GRZ"})),
            gfz=parse_number(own_text(el, {"GFZ"})),
            max_floors=int(floors) if floors and floors.isdigit() else None,
        ))

    # Pass 2: plans; emit each with its zones.
    for el in iter_gml_features(f"{d}/bp_plan_page_*.gml", {"BP_Plan"}):
        mgr = own_text(el, {"xplanMgrPlanId"})
        geom = gml_geometry(el)
        if geom is None:
            out.skipped += 1
            continue
        name = own_text(el, {"name"}) or own_text(el, {"xpPlanName"})
        muni = parse_bracket(own_text(el, {"gemeinde"}), "Gemeinde")
        status = own_text(el, {"rechtsstandWert"}) or \
            RECHTSSTAND_BP.get(own_text(el, {"rechtsstand"}) or "")
        zones = zones_by_plan.pop(mgr, []) if mgr else []
        link = syn_doc_link(own_text(el, {"externeReferenz"}))
        if link is None and link_for_name and name:
            link = link_for_name(name)
        plan_id = out.add_plan(
            own_text(el, {"gmlId"}) or name or f"p{out.plan_count}",
            to4326(geom), name=name, municipality=muni, plan_type="BP",
            status=status, stichtag=own_text(el, {"inkrafttretensDatum"}),
            level="content" if zones else "boundary", link=link, source=src,
        )
        if plan_id:
            for z in zones:
                out.add_zone(plan_id, z["source_id"], z["geom"], art=z["art"],
                             allg=z["allg"], grz=z["grz"], gfz=z["gfz"],
                             max_floors=z["max_floors"])
    orphans = sum(len(v) for v in zones_by_plan.values())
    if orphans:
        print(f"  note ({out.land}): {orphans} Teilflächen without a matching "
              f"BP_Plan (left out — never guess)")


def run_hh(out: Out) -> None:
    """Hamburg's XPlanSyn carries no externeReferenz; the plan PDF comes from
    the city's own 'bplaene' dataset (`planrecht` per plan name), so every
    link is one Hamburg publishes — none is constructed here."""
    path = Path("downloads/bplan_02/bplaene_links.json")
    links = json.load(open(path, encoding="utf-8")) if path.exists() else {}
    run_xplansyn(
        out, "XPlanungsdaten Hamburg, Freie und Hansestadt Hamburg, BSW (dl-de/by-2.0)",
        link_for_name=links.get,
    )


def run_sh(out: Out) -> None:
    run_xplansyn(out, "XPlanung Schleswig-Holstein, © GDI-SH / Gemeinden "
                      "(dl-de/by-2.0)")


def run_hb(out: Out) -> None:
    run_xplansyn(out, "XPlanung Bremen, Stadtgemeinde Bremen, SBMS (CC-BY)")


def run_st(out: Out) -> None:
    run_xplansyn(out, "XPlanung Sachsen-Anhalt, GDI-LSA (dl-de/zero-2.0)")


NRW_PLANTYP = {"1000": "BP", "2000": "FP", "3000": "SO", "4000": "SO"}


def run_nrw(out: Out) -> None:
    """NRW: statewide GeoPackage 'Räumliche Pläne nach BauGB' (dl-de/by-2.0,
    © Land NRW) — outlines + per-plan scan/text links."""
    import geopandas as gpd

    src = "Räumliche Pläne nach BauGB, © Land NRW (dl-de/by-2.0)"
    gdf = gpd.read_file("downloads/bplan_05/bplan.gpkg", layer="PlaeneNachBauGB")
    gdf = gdf.to_crs(4326)
    none = {None, "None", "nan", ""}
    for _, r in gdf.iterrows():
        get = lambda k: (None if str(r.get(k)) in none else str(r.get(k)))  # noqa: E731
        datum = get("datum")
        # Municipalities put free text in the URL fields too ("Nicht
        # vorhanden", "0", bare hostnames): only real http(s) URLs count.
        link = next((u for u in (get("scanurl"), get("texturl"), get("sonsturl"))
                     if u and re.match(r"https?://\S+$", u.strip())), None)
        out.add_plan(
            get("planid") or f"p{out.plan_count}",
            r.geometry,
            name=get("name") or get("nr"),
            municipality=get("kommune"),
            plan_type=NRW_PLANTYP.get(get("plantyp") or "", "BP"),
            status=RECHTSSTAND_BP.get(get("stand") or "", get("stand")),
            stichtag=datum[:10] if datum else None,
            level="boundary",
            link=link,
            source=src,
        )


def run_th(out: Out) -> None:
    """Thüringen: statewide bulk XPlanGML 6.1 (CC BY 4.0, © GDI-Th) —
    outlines + PDF/georeferenced raster links."""
    parse_xplan_gml(
        Path("downloads/bplan_16/Bauleitplanung_XPlanung.gml"), out,
        to4326=lambda g: auto4326(g),
        source="Bauleitplanung Thüringen, © GDI-Th (CC BY 4.0)",
    )


def epoch_date(v) -> str | None:
    """ArcGIS epoch-millis -> ISO date."""
    try:
        ms = float(v)
    except (TypeError, ValueError):
        return None
    if ms <= 0:
        return None
    return datetime.utcfromtimestamp(ms / 1000).date().isoformat()


def run_sn(out: Out) -> None:
    """Sachsen: RAPIS ArcGIS REST (dl-de/by-2.0) — Geltungsbereiche in Kraft.
    Attribution per rapis.sachsen.de: 'RAPIS Sachsen'."""
    src = "RAPIS Sachsen, Landesdirektion Sachsen (dl-de/by-2.0)"
    for f in geojson_features("downloads/bplan_14/bplan_page_*.json"):
        p = f.get("properties") or {}
        name = p.get("NAME")
        standort = p.get("STANDORT")
        if name and standort and str(standort).strip() not in ("", " "):
            name = f"{name} ({standort})"
        out.add_plan(
            f"rapis-{p.get('OBJECTID')}",
            shape_of(f),
            name=name,
            municipality=p.get("GEMEINDE"),
            plan_type="BP",
            status=p.get("STATUS"),
            stichtag=epoch_date(p.get("DAT_BEKANN")) or epoch_date(p.get("DAT_SATZ")),
            level="boundary",
            link=None,
            source=src,
        )


def run_bw(out: Out) -> None:
    """Baden-Württemberg: statewide XPlanung WFS (dl-de/by-2.0, © Geoportal
    Raumordnung BW) — BP_Plan outlines only; partial statewide coverage."""
    src = ("XPlanung BPL landesweit, © Daten aus dem Geoportal Raumordnung "
           "Baden-Württemberg (dl-de/by-2.0)")
    for el in iter_gml_features("downloads/bplan_08/bp_plan_page_*.gml",
                                {"BP_Plan"}):
        geom = gml_geometry(el)
        if geom is None:
            out.skipped += 1
            continue
        gml_id = next((v for k, v in el.attrib.items() if local(k) == "id"), None)
        name = own_text(el, {"name"})
        nummer = own_text(el, {"nummer"})
        if name and nummer and nummer not in name:
            name = f"{name} ({nummer})"
        out.add_plan(
            gml_id or name or f"p{out.plan_count}",
            auto4326(geom),
            name=name,
            municipality=first_text(el, {"gemeindeName"}),
            plan_type="BP",
            status=RECHTSSTAND_BP.get(own_text(el, {"rechtsstand"}) or "",
                                      own_text(el, {"rechtsstand"})),
            stichtag=own_text(el, {"inkrafttretensDatum", "genehmigungsDatum"}),
            level="boundary",
            link=None,
            source=src,
        )


def run_rp(out: Out) -> None:
    """Rheinland-Pfalz: 'Metadaten Bebauungspläne RP' (dl-de/by-2.0, Zentrale
    Stelle GDI-RP). The link is the plan's published ISO metadata page, which
    links the georeferenced scan. responsible_party_* fields (contact names
    and e-mails) are deliberately NOT kept — no personal data, ever."""
    src = "Metadaten Bebauungspläne RP, Zentrale Stelle GDI-RP (dl-de/by-2.0)"
    for f in geojson_features("downloads/bplan_07/bplan_page_*.json"):
        p = f.get("properties") or {}
        title = (p.get("title") or "").strip() or None
        muni = None
        if title and " - " in title:
            muni = title.rsplit(" - ", 1)[1].strip() or None
            muni = re.sub(r"^(Ortsgemeinde|Stadt|Verbandsgemeinde|Gemeinde)\s+", "", muni) \
                if muni else None
        m = re.search(r"\[(BPlan\.[\d.]+)\]", p.get("abstract") or "")
        out.add_plan(
            m.group(1) if m else (p.get("uuid") or p.get("metadata_id")),
            shape_of(f),
            name=title,
            municipality=muni,
            plan_type="BP",
            status=None,  # the metadata layer carries no legal status
            stichtag=None,
            level="boundary",
            link=p.get("link"),
            source=src,
        )


VG250 = "/Users/benjamin/1sense/1sense-mcp/scripts/ingest/downloads/vg250/vg250_ebenen_0101/DE_VG250.gpkg"


def gemeinde_names() -> dict[str, str]:
    """AGS -> Gemeinde name from BKG VG250 (dl-de/by-2.0)."""
    import pyogrio

    path = VG250 if Path(VG250).exists() else "downloads/vg250/vg250_ebenen_0101/DE_VG250.gpkg"
    df = pyogrio.read_dataframe(path, layer="vg250_gem", columns=["AGS", "GEN"],
                                read_geometry=False)
    return dict(zip(df["AGS"], df["GEN"]))


MINO_SRC = ("Geltungsbereiche der Bauleitpläne in Deutschland © Minonexus GmbH, CC BY 4.0 "
            "(Zusammenstellung kommunaler Quellen)")


def mino_plans(land_code: str):
    """Yields (plan_id, geom_4326, ags, lizenz, stufe) from a Minonexus
    GeoPackage. Their public edition masks name/status/links — those stay
    NULL here, never filled in."""
    import geopandas as gpd

    gdf = gpd.read_file(f"downloads/bplan_mino/{land_code}.gpkg", layer="BP_Plan",
                        columns=["plan_id", "ags", "lizenz", "stufe"])
    gdf = gdf.to_crs(4326)
    for _, r in gdf.iterrows():
        if r.geometry is None or r.geometry.is_empty:
            continue
        yield (str(r["plan_id"]), r.geometry, str(r["ags"] or ""),
               str(r["lizenz"] or "keine-angabe"), str(r["stufe"] or ""))


def add_mino(out: Out, land_code: str, skip=None) -> int:
    """Minonexus outlines as boundary plans. `skip(geom)` drops outlines that
    duplicate a richer plan already written for this Land."""
    names = gemeinde_names()
    skipped = 0
    for pid, geom, ags, _lizenz, _stufe in mino_plans(land_code):
        if skip and skip(geom):
            skipped += 1
            continue
        out.add_plan(
            f"mino-{pid}", geom, name=None, municipality=names.get(ags),
            plan_type="BP", status=None, stichtag=None, level="boundary", link=None,
            source=MINO_SRC,
        )
    return skipped


def overlap_index(geoms):
    """skip(geom) -> True when geom covers the same area as one of `geoms`
    (IoU >= 0.6): the same plan delivered by two sources."""
    from shapely.strtree import STRtree

    geoms = [g.buffer(0) if not g.is_valid else g for g in geoms]
    tree = STRtree(geoms)

    def skip(g):
        g = g.buffer(0) if not g.is_valid else g
        for i in tree.query(g):
            other = geoms[int(i)]
            inter = g.intersection(other).area
            if inter and inter / g.union(other).area >= 0.6:
                return True
        return False
    return skip


HANNOVER_SRC = "Bebauungspläne rechtsverbindlich, Landeshauptstadt Hannover (Hannover-GIS)"
HANNOVER_PDF = "https://www.hannover-gis.de/GIS/bplan/download.action?filename={f}&filetype=pdf"


def hannover_details(path: Path) -> dict[int, dict]:
    """Per-Änderung facts from the viewer's detail fragment: {änderung:
    {title, status, pdf}}. Änderung 0 is the original plan."""
    import html as htmllib

    text = path.read_text(encoding="utf-8", errors="replace")
    found: dict[int, dict] = {}
    for m in re.finditer(r"<h3>(.*?)</h3>\s*<div>(.*?)</div>", text, re.S):
        head = htmllib.unescape(m.group(1)).replace("\xa0", " ").strip()
        body = m.group(2)
        k = re.match(r"Änderung (\d+)", head)
        idx = int(k.group(1)) if k else 0

        def cell(label, body=body):
            c = re.search(rf"<td>{label}</td>\s*<td>(.*?)</td>", body, re.S)
            if not c:
                return None
            return htmllib.unescape(re.sub(r"<[^>]+>", "", c.group(1))).strip() or None
        pdf = re.search(r"downloadBplan\('([^']+)',\s*'pdf'\)", body)
        found[idx] = {"title": cell("Arbeitstitel"), "status": cell("Status"),
                      "pdf": pdf.group(1) if pdf else None}
    return found


def add_hannover(out: Out) -> list:
    """Landeshauptstadt Hannover from its public B-Plan viewer (see
    download_bplan.dl_ni): one plan per BPlanUID (<nr>X<Änderung>), the
    union of its Teilflächen; name, status and PDF from the detail fragment.
    Returns the plan geometries (for Minonexus dedup)."""
    import urllib.parse

    from shapely.geometry import shape
    from shapely.ops import unary_union

    base = Path("downloads/bplan_03")
    feats = json.loads((base / "hannover_features.json").read_text())["features"]
    parts: dict[str, list] = {}
    for f in feats:
        p = f.get("properties") or {}
        uid = p.get("BPlanUID") or ""
        if p.get("BPlanGBLayer") == "textbpl" or not re.match(r"^.+X\d+$", uid):
            continue  # label points, not areas
        try:
            g = shape(f["geometry"])
        except Exception:  # noqa: BLE001 — unreadable geometry: skip, never guess
            out.skipped += 1
            continue
        if g.geom_type in ("Polygon", "MultiPolygon") and not g.is_empty:
            parts.setdefault(uid, []).append(g if g.is_valid else g.buffer(0))
    to4326 = transformer(25832)
    geoms = []
    for uid, gs in sorted(parts.items()):
        nr, aend = uid.rsplit("X", 1)
        aend = int(aend)
        det_path = base / "hannover_details" / f"{re.sub(r'[^0-9A-Za-z_-]', '_', nr)}.html"
        det = hannover_details(det_path).get(aend, {}) if det_path.exists() else {}
        label = f"B-Plan {nr}" + (f", {aend}. Änderung" if aend else "")
        name = f"{label} – {det['title']}" if det.get("title") else label
        link = HANNOVER_PDF.format(f=urllib.parse.quote(det["pdf"])) if det.get("pdf") else None
        geom = to4326(unary_union(gs))
        if out.add_plan(f"hannover-{uid}", geom, name=name, municipality="Hannover",
                        plan_type="BP", status=det.get("status"), level="boundary",
                        link=link, source=HANNOVER_SRC):
            geoms.append(geom)
    print(f"  NI: {len(geoms)} Hannover plans")
    return geoms


def _clean_url(u) -> str | None:
    import urllib.parse

    u = (u or "").strip().replace("\\", "/")
    # Absolute URL with a document path — a bare homepage ("https://www.lehrte.de")
    # is not a link to the plan.
    if not re.match(r"^https?://[^/]+/.+", u, re.I):
        return None
    return urllib.parse.quote(u, safe=":/?&=%#+~.,;@!$'()*-_")


def _past_date(s) -> str | None:
    """ISO date, or None for values in the future (source typos such as
    '2072-02-17' for a 1972 plan) — never repaired by guessing."""
    d = iso_date(s)
    if not d or not re.match(r"^\d{4}-\d{2}-\d{2}$", d):
        return None
    if d < "1900-01-02":  # 1899-12-30 / 1900-01-01: "empty" placeholders in ArcGIS sources
        return None
    return d if d <= datetime.now().date().isoformat() else None


def add_region_hannover(out: Out) -> list:
    """Named plans for Langenhagen (INSPIRE PLU WFS, CC BY 4.0), Garbsen and
    Lehrte (municipal ArcGIS services). Returns their geometries."""
    from shapely.geometry import shape

    base = Path("downloads/bplan_03")
    geoms = []

    def add(src_id, f, **kw):
        try:
            g = shape(f["geometry"])
        except Exception:  # noqa: BLE001 — unreadable geometry: skip, never guess
            out.skipped += 1
            return
        if out.add_plan(src_id, g, plan_type="BP", level="boundary", **kw):
            geoms.append(g)

    # Langenhagen: EPSG:4258 (≈ WGS84 at this scale), lon/lat in GeoJSON.
    docs: dict[str, str] = {}
    for d in json.loads((base / "langenhagen_OfficialDocumentation.json").read_text())["features"]:
        p = d["properties"]
        lid, link = p.get("localId") or "", _clean_url(p.get("link"))
        m = re.match(r"^OfficialDocumentation_(.+)_B-Plan_(\w+)$", lid)
        if m and link and (m.group(2) == "Planzeichnung" or m.group(1) not in docs):
            docs[m.group(1)] = link
    src = "B-Pläne Stadt Langenhagen (INSPIRE PLU), CC BY 4.0"
    for f in json.loads((base / "langenhagen_SpatialPlan.json").read_text())["features"]:
        p = f["properties"]
        lid = p.get("localId") or ""
        add(f"lgh-{lid}", f, name=p.get("officialTitle") or p.get("alternativeTitle"),
            municipality="Langenhagen", stichtag=_past_date((p.get("validFrom") or "")[:10]),
            link=docs.get(lid.removeprefix("SpatialPlan_")), source=src)

    src = "Bebauungspläne Stadt Garbsen"
    for i, f in enumerate(json.loads((base / "garbsen.geojson").read_text())["features"]):
        p = f["properties"]
        name = (p.get("PLANNAME") or p.get("PLAN_NR") or "").strip() or None
        if name and p.get("FASSUNG") and p["FASSUNG"] != "Urschrift":
            name = f"{name}, {p['FASSUNG']}"
        add(f"garbsen-{p.get('FID', f.get('id', i))}", f, name=name, municipality="Garbsen",
            status=(p.get("STAND") or "").replace("rechtkräftig", "rechtskräftig") or None,
            stichtag=_past_date(p.get("Datum_Inkrafttreten")),
            link=_clean_url(p.get("Urkunde")), source=src)

    src = "Bauleitplanung Stadt Lehrte"
    for i, f in enumerate(json.loads((base / "lehrte.geojson").read_text())["features"]):
        p = f["properties"]
        nr, title = (p.get("PLAN_NR") or "").strip(), (p.get("PLANNAME") or "").strip()
        name = " ".join(x for x in (nr, title) if x) or None
        if name and p.get("FASSUNG") and p["FASSUNG"] != "Urschrift":
            name = f"{name}, {p['FASSUNG']}"
        inkraft = p.get("INKRAFT")
        stichtag = (datetime.utcfromtimestamp(inkraft / 1000).date().isoformat()
                    if isinstance(inkraft, (int, float)) else None)
        add(f"lehrte-{p.get('OBJECTID', f.get('id', i))}", f, name=name, municipality="Lehrte",
            status=p.get("STAND") or None, stichtag=_past_date(stichtag),
            link=_clean_url(p.get("URKUNDE")) or _clean_url(p.get("URL")), source=src)
    # Pattensen + Hemmingen: XPlanGML BP_Plan via GovConnect WFS (CRS84).
    for key, muni in (("pattensen", "Pattensen"), ("hemmingen", "Hemmingen")):
        src = f"XPlanung Bebauungspläne Stadt {muni} (GovConnect), dl-de/zero-2.0"
        for f in json.loads((base / f"{key}_BP_Plan.json").read_text())["features"]:
            p = f["properties"]
            names = p.get("referenzName") or []
            urls = p.get("referenzURL") or []
            if isinstance(names, str):
                names, urls = [names], [urls]
            docs = [(n or "", _clean_url(u)) for n, u in zip(names, urls)]
            # Prefer the Rechtsplan/Urkunde, then any PDF.
            link = next((u for n, u in docs if u and re.search(r"Urkunde|Rechtsplan|Abschrift", n)), None) \
                or next((u for _n, u in docs if u and u.lower().endswith(".pdf")), None)
            add(f"{key}-{p.get('gml_id')}", f, name=(p.get("name") or "").strip() or None,
                municipality=muni,
                status=RECHTSSTAND_BP.get(str(p.get("rechtsstand") or "")),
                stichtag=_past_date(p.get("inkrafttretensDatum")), link=link, source=src)

    # Neustadt a. Rbge.: ArcGIS MapServer, names but no documents.
    src = "Bebauungspläne Stadt Neustadt a. Rbge. (Geoportal hannIT)"
    seen_kombi = set()
    for key in ("neustadt", "neustadt_extra"):
        for f in json.loads((base / f"{key}.geojson").read_text())["features"]:
            p = f["properties"]
            kombi = (p.get("KOMBI") or "").replace(" ", "")
            if key == "neustadt_extra" and kombi in seen_kombi:
                continue  # layer 1 repeats plans already in the overview layer
            seen_kombi.add(kombi)
            nr, title = (p.get("NUMMER") or "").strip(), (p.get("NAME") or "").strip()
            zusatz = (p.get("ZUSATZ") or "").strip()
            name = " ".join(x for x in (nr, title) if x) or None
            if name and zusatz and zusatz != "-":
                name = f"{name}, {zusatz}"
            oid = p.get("OBJECTID", f.get("id"))
            add(f"{key}-{oid}", f, name=name, municipality="Neustadt am Rübenberge",
                stichtag=_past_date(p.get("DATUM")), source=src)
    print(f"  NI: {len(geoms)} plans from Langenhagen/Garbsen/Lehrte/Pattensen/Hemmingen/Neustadt")
    return geoms


INSPIRE_STEP = {"legalForce": "rechtskräftig", "obsolete": "außer Kraft",
                "adoption": "Satzungsbeschluss", "elaboration": "in Aufstellung"}


def _esri_polygon(geom):
    """Esri JSON rings (clockwise = outer, counter-clockwise = hole) → shapely."""
    from shapely.geometry import MultiPolygon, Polygon

    outers, holes = [], []
    for ring in (geom or {}).get("rings") or []:
        if len(ring) < 4:
            continue
        area = sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(ring, ring[1:]))
        (outers if area < 0 else holes).append(ring)
    polys = []
    for o in outers:
        shell = Polygon(o)
        polys.append(Polygon(o, [h for h in holes if shell.contains(Polygon(h).representative_point())]))
    if not polys:
        return None
    return polys[0] if len(polys) == 1 else MultiPolygon(polys)


def add_more_ni(out: Out) -> list:
    """Region-Hannover towns on NOLIS / ipsyscon / own servers, plus the
    cities of Hildesheim and Braunschweig. Returns the geometries."""
    from shapely import wkt as shapely_wkt
    from shapely.geometry import shape
    from shapely.ops import unary_union

    base = Path("downloads/bplan_03")
    geoms = []
    to4326 = transformer(25832)

    def safe_shape(gj):
        try:
            return shape(gj)
        except Exception:  # noqa: BLE001 — degenerate ring: drop that part, never guess
            out.skipped += 1
            return None

    def union(parts):
        parts = [x if x.is_valid else x.buffer(0) for x in parts if x is not None]
        return unary_union(parts) if parts else None

    def add(src_id, g, plan_type="BP", **kw):
        if g is None or g.is_empty:
            out.skipped += 1
            return
        if not g.is_valid:
            g = g.buffer(0)
        if out.add_plan(src_id, g, plan_type=plan_type, level="boundary", **kw):
            geoms.append(g)

    # NOLIS map REST towns (GeoJSON in WGS84). Stade's navigator is the
    # Landkreis one; only Hansestadt Stade's records are taken from it.
    nolis = {"wedemark": ("Wedemark", "03241019"), "wunstorf": ("Wunstorf", "03241021"),
             "gehrden": ("Gehrden", "03241006"), "springe": ("Springe", "03241017"),
             "sehnde": ("Sehnde", "03241016"), "ronnenberg": ("Ronnenberg", "03241014"),
             "stade": ("Stade", "03359038"), "buxtehude": ("Buxtehude", "03359010"),
             "bergen": ("Bergen", "03351004"),
             "schaumburg": (None, None)}  # several municipalities: name from each record's AGS
    gnames = gemeinde_names()
    nolis_file = {"buxtehude": "stade"}  # Buxtehude's records are in the Stade navigator
    bux_start = bux_end = 0
    for key, (muni, ags) in nolis.items():
        src = f"Bauleitpläne Stadt/Gemeinde {muni} (NOLIS)"
        if key == "buxtehude":
            bux_start = len(geoms)
        for r in json.loads((base / f"{nolis_file.get(key, key)}_nolis.json").read_text()):
            if (ags and r.get("ags") and r["ags"] != ags) or (r.get("name") or "").startswith("nolis_test"):
                continue  # other municipality's or test records
            parts = [safe_shape(f["geometry"]) for f in (r.get("geo") or {}).get("features") or []
                     if f.get("geometry") and f["geometry"].get("type") in ("Polygon", "MultiPolygon")]
            nr = (r.get("number") or "").strip()
            title = (r.get("name") or "").strip().replace("_", " – ")
            # Titles like "Ditterke – Bebauungsplan Nr. 03" already carry the number.
            name = title if not nr or nr in title or re.search(
                r"\b(Nr\.|Bebauungsplan|B-Plan)\b", title) else f"{nr} {title}"
            status = next((c[1] for c in r.get("categories") or []
                           if isinstance(c, list) and len(c) > 1 and c[0] == "Verfahren"), None)
            files = [f.get("uri") for f in r.get("files") or []]
            link = _clean_url(r.get("scope_uri")) or next(
                (u for u in map(_clean_url, files) if u), None) or _clean_url(r.get("link"))
            add(f"{key}-{r.get('reference')}", union(parts),
                name=name or None, municipality=muni or gnames.get(r.get("ags") or ""),
                status=status,
                stichtag=_past_date(r.get("sort")), link=link, source=src)
        if key == "buxtehude":
            bux_end = len(geoms)
    bux_skip = overlap_index(geoms[bux_start:bux_end]) if bux_end > bux_start else None

    # Older NOLIS navigator (EPSG:25832): Barsinghausen, Burgdorf.
    for key, muni in (("barsinghausen", "Barsinghausen"), ("burgdorf", "Burgdorf")):
        src = f"Bauleitpläne Stadt {muni} (NOLIS Navigator)"
        for r in json.loads((base / f"{key}_nolis_old.json").read_text()):
            parts = [safe_shape(g) for g in r.get("geometries") or []]
            nr, title = (r.get("number") or "").strip(), (r.get("title") or "").strip()
            name = title if not nr or nr in title else f"{nr} {title}"
            add(f"{key}-{r['id']}", to4326(union(parts)) if parts else None,
                name=name or None, municipality=muni, status=r.get("status"),
                link=_clean_url(r.get("page")), source=src)

    # ipsyscon Planauskunft: Uetze (relative PDF paths), Wennigsen.
    for key, muni, docbase in (("uetze", "Uetze", "https://hosting.ipsyscon.de/dokumente_uetze/"),
                               ("wennigsen", "Wennigsen (Deister)", None)):
        src = f"Planauskunft Gemeinde {muni}"
        for f in json.loads((base / f"{key}.geojson").read_text())["features"]:
            p = f["properties"]
            name = (p.get("PLANNAME") or p.get("PLAN_NR") or "").strip().replace("_", " ") or None
            fass = (p.get("FASSUNG") or "").strip()
            if name and fass and fass != "Urschrift" and fass not in name:
                name = f"{name}, {fass}"
            inkraft = p.get("INKRAFT")
            stichtag = None
            if isinstance(inkraft, (int, float)) and inkraft > -2208988800000:  # > 1900-01-01
                stichtag = datetime.utcfromtimestamp(inkraft / 1000).date().isoformat()
            urk = (p.get("URKUNDE") or "").strip()
            if urk and docbase and not urk.lower().startswith("http"):
                urk = docbase + urk.replace("\\", "/")
            status = (p.get("STAND") or "").strip() or RECHTSSTAND_BP.get(str(p.get("BPRECHTSSTAND") or ""))
            add(f"{key}-{p.get('OBJECTID')}", shape(f["geometry"]) if f.get("geometry") else None,
                name=name, municipality=muni, status=status,
                stichtag=_past_date(stichtag), link=_clean_url(urk), source=src)

    # Burgwedel: ArcGIS MapServer.
    src = "B-Plan-Übersicht Stadt Burgwedel"
    for f in json.loads((base / "burgwedel.geojson").read_text())["features"]:
        p = f["properties"]
        nr, title = (p.get("Bplannr") or "").strip(), (p.get("Bplanname") or "").strip()
        name = " ".join(x for x in (nr, title) if x) or None
        fass = (p.get("Fassung_Planstand") or "").strip()
        if name and fass and fass != "Urfassung":
            name = f"{name}, {fass}"
        add(f"burgwedel-{p.get('OBJECTID')}", shape(f["geometry"]) if f.get("geometry") else None,
            name=name, municipality="Burgwedel", stichtag=_past_date(p.get("Rechtskraft")),
            link=_clean_url(p.get("PlanURL")), source=src)

    # Seelze: WFS (o-sp.de open data, dl-de/by-2.0).
    src = "Bauleitpläne Stadt Seelze (o-sp.de), dl-de/by-2.0"
    for f in json.loads((base / "seelze.geojson").read_text())["features"]:
        p = f["properties"]
        name = (p.get("name") or "").strip().replace("_", " ") or None
        status = (p.get("vschrittaktuell") or "").strip() or RECHTSSTAND_BP.get(str(p.get("stand") or ""))
        add(f"seelze-{p.get('planid')}", shape(f["geometry"]) if f.get("geometry") else None,
            name=name, municipality="Seelze", status=status,
            stichtag=_past_date(p.get("rechtskraft_datum")), link=_clean_url(p.get("url")),
            source=src)

    # Laatzen: plan search on laatzen.de (WKT, EPSG:25832); no document links.
    src = "Bebauungspläne Stadt Laatzen"
    for r in json.loads((base / "laatzen.json").read_text()):
        g = to4326(shapely_wkt.loads(r["wkt"])) if r.get("wkt") else None
        add(f"laatzen-{r['identifier']}", g, name=r.get("title"), municipality="Laatzen",
            source=src)

    # Hildesheim: INSPIRE PLU WFS (dl-de/by-2.0), PDF via OfficialDocumentation.
    docs: dict[str, tuple[str, str]] = {}
    for d in json.loads((base / "hildesheim_OfficialDocumentation.json").read_text())["features"]:
        cit = ((d.get("properties") or {}).get("planDocument") or {}).get("DocumentCitation") or {}
        link = _clean_url(cit.get("link"))
        if link:
            docs[d.get("id")] = (cit.get("shortName") or "", link)
    src = "Bebauungspläne Stadt Hildesheim (INSPIRE PLU), dl-de/by-2.0"
    for f in json.loads((base / "hildesheim_SpatialPlan.json").read_text())["features"]:
        p = f["properties"]
        refs = [(r.get("href") or "").lstrip("#") for r in p.get("officialDocument") or []
                if isinstance(r, dict)]
        cands = [docs[r] for r in refs if r in docs]
        link = next((u for s, u in cands if s == "Rechtsverbindlich" and u.lower().endswith(".pdf")),
                    None) or next((u for _s, u in cands if u.lower().endswith(".pdf")), None)
        step = ((p.get("processStepGeneral") or {}).get("href") or "").rsplit("/", 1)[-1]
        name = re.sub(r"\s+", " ", (p.get("officialTitle") or "")).strip() or p.get("alternativeTitle")
        add(f"hildesheim-{f.get('id')}", shape(f["geometry"]) if f.get("geometry") else None,
            name=name, municipality="Hildesheim", status=INSPIRE_STEP.get(step),
            stichtag=_past_date(p.get("validFrom")), link=link, source=src)

    # Braunschweig: FRISBI Bebauungsplanauskunft (find → Esri rings in WGS84).
    raw = {str(a["OBJECTID"]): a for a in json.loads((base / "braunschweig_attrs.json").read_text())}
    src = "Bebauungsplankataster Stadt Braunschweig"
    for r in json.loads((base / "braunschweig_find.json").read_text()):
        oid = str(r["attributes"].get("OBJECTID"))
        a = raw.get(oid, {})
        code = (a.get("BPLAN_NAME") or r["attributes"].get("BPLAN_NAME") or "").strip()
        kind = "Örtliche Bauvorschrift" if a.get("PLANART") == 2 else "B-Plan"
        doc = (a.get("DOKUMENT9") or "").strip()
        link = _clean_url("https://geoportal.braunschweig.de/GIS_Docs/BPlankataster/" + doc) if doc else None
        add(f"braunschweig-{oid}", _esri_polygon(r.get("geometry")),
            name=f"{kind} {code}" if code else None, municipality="Braunschweig",
            status="gültig", link=link, source=src)
    # Göttingen: INSPIRE PLU layer on ArcGIS (dl-de/by-2.0); includes
    # plans in Aufstellung and a few other Satzungen (plan_type SO).
    src = "Bebauungspläne Stadt Göttingen (INSPIRE PLU), dl-de/by-2.0"
    for f in json.loads((base / "goettingen.geojson").read_text())["features"]:
        p = f["properties"]
        name = (p.get("officialTitle") or "").strip().strip('"').strip() or p.get("Bezeichnung")
        kind = "SO" if "Satzung" in (p.get("PLANARTTXT") or "") else "BP"
        g = safe_shape(f["geometry"]) if f.get("geometry") else None
        if g is None or g.is_empty:
            out.skipped += 1
            continue
        if out.add_plan(f"goettingen-{p.get('OBJECTID')}", g if g.is_valid else g.buffer(0),
                        name=name, municipality="Göttingen", plan_type=kind,
                        status=p.get("STAND"), stichtag=_past_date(p.get("validFrom")),
                        level="boundary", link=_clean_url(p.get("planDocument")), source=src):
            geoms.append(g)

    # Wolfsburg: INSPIRE download WFS (EPSG:25832, dl-de/by-2.0); legally
    # binding plans only. The one amendment a record may carry shares the
    # base plan's outline in the source, so it is named, not split off.
    src = "Bebauungsplanübersicht Stadt Wolfsburg, dl-de/by-2.0"
    for f in json.loads((base / "wolfsburg.geojson").read_text())["features"]:
        p = f["properties"]
        name = (p.get("bplan") or "").strip() or None
        aend = (p.get("bplan_aenderung") or "").strip()
        if name and aend:
            name = f"{name} (geändert: {aend})"
        g = safe_shape(f["geometry"]) if f.get("geometry") else None
        add(f"wolfsburg-{p.get('id')}", to4326(g) if g is not None else None,
            name=name, municipality="Wolfsburg", status="rechtskräftig",
            stichtag=_past_date(p.get("datum_rechtskraft")),
            link=_clean_url(p.get("link_bplan")), source=src)
    # Osnabrück: ArcGIS MapServer (dl-de/by-2.0 "Stadt Osnabrück, Fachdienst
    # Geodaten"). Names mostly from the viewer popup (download_bplan.py).
    src = "Bebauungspläne Stadt Osnabrück, Fachdienst Geodaten, dl-de/by-2.0"
    osn = json.loads((base / "osnabrueck.json").read_text())
    for f in osn["binding"]:
        p = f["properties"]
        nr = (p.get("B_PLAN_NR") or "").strip()
        title = (p.get("Bezeichnung") or "").strip() or (p.get("popup_name") or "").strip()
        name = " ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None
        pdf = (p.get("PDF_Datei") or "").strip()
        link = _clean_url("https://geo.osnabrueck.de/bplan_PDF/" + pdf) if pdf else None
        add(f"osnabrueck-{p.get('OBJECTID_1')}", safe_shape(f["geometry"]) if f.get("geometry") else None,
            name=name, municipality="Osnabrück",
            status=(p.get("Verfahrsstand") or "").strip() or "rechtsverbindlich",
            stichtag=_past_date(p.get("popup_inkraft")), link=link, source=src)
    for f in osn["pending"]:
        p = f["properties"]
        nr = (p.get("B_PLAN_NR") or "").strip()
        title = (p.get("Bezeichnung") or "").strip()
        name = " ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None
        add(f"osnabrueck-verf-{p.get('OBJECTID')}", safe_shape(f["geometry"]) if f.get("geometry") else None,
            name=name, municipality="Osnabrück",
            status=(p.get("Verfahrensstand") or "").strip() or "im Verfahren", source=src)

    # Oldenburg: ArcGIS Enterprise MapServer; the layer is the status; PDFs
    # are feature attachments ("<Nr> Planzeichnung.pdf").
    olms = ("https://gis4ol.oldenburg.de/portal/sharing/servers/b0a09ae4c16f48e09d380fb5208427b3/"
            "rest/services/FD400/FD400_Bebauungsplanauskunft/MapServer")
    status_by_layer = {"12": "rechtsverbindlich", "7": "in Aufstellung"}
    src = "Bebauungsplanauskunft Stadt Oldenburg (Oldb)"
    for lid, feats in json.loads((base / "oldenburg.json").read_text()).items():
        for f in feats:
            p = f["properties"]
            nr, title = (p.get("Planverfahren") or "").strip(), (p.get("Name") or "").strip()
            name = " ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None
            atts = p.get("attachments") or []
            att = next((a for a in atts if "planzeichnung" in (a.get("name") or "").lower()), None) \
                or next((a for a in atts if (a.get("name") or "").lower().endswith(".pdf")), None)
            link = f"{olms}/{lid}/{p['OBJECTID']}/attachments/{att['id']}" if att else None
            rv = p.get("rechtsverbindlich")
            stichtag = (datetime.utcfromtimestamp(rv / 1000).date().isoformat()
                        if isinstance(rv, (int, float)) else None)
            add(f"oldenburg-{lid}-{p['OBJECTID']}", safe_shape(f["geometry"]) if f.get("geometry") else None,
                name=name, municipality="Oldenburg (Oldb)", status=status_by_layer.get(lid),
                stichtag=_past_date(stichtag), link=link, source=src)
    # Celle: GovConnect WFS CSV (WKT, EPSG:25832), dl-zero-de/2.0. `fid` is
    # not unique, so the id combines number, Fassung and fid.
    src = "Bebauungspläne Stadt Celle (GovConnect), dl-zero-de/2.0"
    for r in json.loads((base / "celle.json").read_text()):
        nr, title = (r.get("Plannnummer") or "").strip(), (r.get("Planname") or "").strip()
        name = " ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None
        fass = (r.get("Fassung") or "").strip()
        if name and fass and fass != "Urschrift":
            name = f"{name}, {fass}"
        g = None
        if r.get("geometryProperty"):
            try:
                g = to4326(shapely_wkt.loads(r["geometryProperty"]))
            except Exception:  # noqa: BLE001 — unreadable WKT: skip, never guess
                g = None
        add(f"celle-{nr}-{fass}-{r.get('fid')}", g, name=name, municipality="Celle",
            status=r.get("Stand") or None, stichtag=_past_date(r.get("Inkraft")),
            link=_clean_url(r.get("Urkunde")), source=src)

    # Salzgitter: ArcGIS Online FeatureServer behind SZMaps (rechtskräftig).
    src = "Bebauungspläne Stadt Salzgitter (SZMaps)"
    for f in json.loads((base / "salzgitter.geojson").read_text())["features"]:
        p = f["properties"]
        nr = (p.get("Kurzbezeichnung") or "").strip()
        title = (p.get("Bezeichnung_des_Bebauungsplanes") or "").strip()
        name = " ".join(x for x in (nr, title) if x) or None
        rk = p.get("Rechtskraft")
        stichtag = (datetime.utcfromtimestamp(rk / 1000).date().isoformat()
                    if isinstance(rk, (int, float)) else None)
        add(f"salzgitter-{p.get('OBJECTID')}", safe_shape(f["geometry"]) if f.get("geometry") else None,
            name=name, municipality="Salzgitter", status="rechtskräftig",
            stichtag=_past_date(stichtag), link=_clean_url(p.get("Pfad_Plan")), source=src)
    def ms_date(v):
        return (datetime.utcfromtimestamp(v / 1000).date().isoformat()
                if isinstance(v, (int, float)) else None)

    # Goslar: ArcGIS Online FeatureServer (rechtskräftig). goslar.de answers
    # 403 to non-browser clients, but the PDF links are the city's own.
    src = "Rechtskräftige Bebauungspläne Stadt Goslar"
    for f in json.loads((base / "goslar.geojson").read_text())["features"]:
        p = f["properties"]
        nr = (p.get("Bebauungsplannummer") or "").strip()
        title = (p.get("Bezeichnung") or "").strip()
        name = " ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None
        add(f"goslar-{p.get('OBJECTID')}", safe_shape(f["geometry"]) if f.get("geometry") else None,
            name=name, municipality="Goslar", status="rechtskräftig",
            stichtag=_past_date(ms_date(p.get("Datum_Rechtskraft"))),
            link=_clean_url(p.get("Bebauungsplan")), source=src)

    # Wolfenbüttel: city Planauskunft (names, status); PDFs are public on the
    # Landkreis server — linked only when that server lists the file.
    src = "Planauskunft Stadt Wolfenbüttel; Plan-PDF: Landkreis Wolfenbüttel"
    wf = json.loads((base / "wolfenbuettel.json").read_text())
    public = set(wf["public_pdfs"])
    for f in wf["city"]:
        p = f["properties"]
        nr, title = (p.get("NUMMER") or "").strip(), (p.get("PLANNAME") or "").strip()
        name = " ".join(x for x in (nr, title) if x) or None
        fass = (p.get("FASSUNG") or "").strip()
        if name and fass and fass != "Urschrift":
            name = f"{name}, {fass}"
        pdf = (p.get("PLANDATEI") or "").strip()
        link = (_clean_url("https://geoportal.lkwf.de/Dokumente/wf_bplaene/" + pdf)
                if pdf in public else None)
        add(f"wolfenbuettel-{p.get('OBJECTID')}",
            safe_shape(f["geometry"]) if f.get("geometry") else None,
            name=name, municipality="Wolfenbüttel", status=(p.get("STAND") or "").strip() or None,
            stichtag=_past_date(ms_date(p.get("INKRAFT"))), link=link, source=src)

    # Hameln: QGIS Server GetFeatureInfo (EPSG:25832); no document links.
    src = "Bebauungsplanauskunft Stadt Hameln (BürgerGIS)"
    hm = json.loads((base / "hameln.json").read_text())
    for key in ("bplan", "aenderung"):
        for f in hm.get(key) or []:
            p = f["properties"]
            if key == "bplan":
                nr = (p.get("Bebauungsplan Nr.") or "").strip()
                title = (p.get("Kurzbezeichnung") or "").strip()
            else:
                nr = (p.get("Änderung Nr") or "").strip()
                title = (p.get("Kurzbeschreibung") or "").strip()
            name = " ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None
            status = "aufgehoben" if (p.get("aufgehoben") or "").strip() else "rechtsverbindlich"
            fid = (f.get("id") or "").rsplit(".", 1)[-1]
            g = safe_shape(f["geometry"]) if f.get("geometry") else None
            add(f"hameln-{key}-{fid}", to4326(g) if g is not None else None,
                name=name, municipality="Hameln", status=status,
                stichtag=_past_date(p.get("rechtsverbindlich")), source=src)

    def de_date(v):
        m = re.fullmatch(r"(\d{2})\.(\d{2})\.(\d{4})", (v or "").strip())
        return f"{m[3]}-{m[2]}-{m[1]}" if m else None

    # Cuxhaven: city ArcGIS Online layer; PDFs on cuxgis.de (the city's own
    # viewer builds the same link). FLP = Fluchtlinienplan, ES/SAN/VS = other
    # Satzungen: all plan_type SO, their status field names the kind.
    src = "Bebauungspläne Stadt Cuxhaven"
    cux_type = {"BP": "BP", "BPÄ": "BP", "VBP": "BP"}
    for f in json.loads((base / "cuxhaven.geojson").read_text())["features"]:
        p = f["properties"]
        kind = (p.get("P_ART_K") or "").strip()
        nr, title = (p.get("P_NR") or "").strip(), (p.get("P_NAME") or "").strip()
        prefix = f"B-Plan {nr}" if nr and cux_type.get(kind) == "BP" else nr
        name = " ".join(x for x in (prefix, title) if x) or None
        pdf = (p.get("Hyperlink") or "").strip()
        link = (_clean_url("https://cuxgis.de/app/bplan/PDF/" + pdf)
                if pdf.lower().endswith(".pdf") and pdf.lower() != "leer.pdf" else None)
        add(f"cuxhaven-{p.get('OBJECTID')}",
            safe_shape(f["geometry"]) if f.get("geometry") else None,
            plan_type=cux_type.get(kind, "SO"), name=name, municipality="Cuxhaven",
            status=(p.get("P_ART_L") or "").strip() or None,
            stichtag=_past_date(de_date(p.get("INKRAFT"))), link=link, source=src)

    # Landkreis Stade member towns (not Hansestadt Stade, which is not in this
    # layer): names, type and Plan-PDF; placeholder "Dummy" PDFs are dropped.
    src = "Bebauungsplan-Bürgerportal Landkreis Stade"
    for f in json.loads((base / "lkstade.geojson").read_text())["features"]:
        p = f["properties"]
        typ = (p.get("TYP") or "").strip()
        is_bp = bool(re.search(r"(Bebauungsplan|Bebeuungsplan|Durchführungsplan|Aufbauplan"
                               r"|Vorhaben- und Erschließungsplan)", typ))
        nr, title = (p.get("Plannummer") or "").strip(), (p.get("LANGNAME") or "").strip()
        name = " ".join(x for x in (f"B-Plan {nr}" if is_bp and nr else nr, title) if x) or None
        if name and typ and typ not in ("Bebauungsplan", "Bebeuungsplan"):
            name = f"{name} ({typ})"
        pdf = (p.get("PDF_PlanZ") or "").strip()
        g = safe_shape(f["geometry"]) if f.get("geometry") else None
        # Buxtehude: the city's navigator records (with PDFs) come first; a
        # Landkreis record is kept only where no navigator outline matches.
        if (bux_skip and g is not None and not g.is_empty
                and (p.get("GEMEINDE_G") or "").strip() == "Buxtehude" and bux_skip(g)):
            continue
        add(f"lkstade-{p.get('OBJECTID')}", g,
            plan_type="BP" if is_bp else "SO", name=name,
            municipality=(p.get("GEMEINDE_G") or "").strip() or None,
            link=None if "/Dummy" in pdf else _clean_url(pdf), source=src)

    # Delmenhorst: o-sp.de plan map (inline GeoJSON, open data dl-de/by-2.0);
    # rdate 0000-00-00 means no date and is dropped by _past_date.
    src = "Bauleitpläne Stadt Delmenhorst (o-sp.de), dl-de/by-2.0"
    for f in json.loads((base / "delmenhorst.geojson").read_text())["features"]:
        p = f["properties"]
        gj = f.get("geometry") or {}
        if gj.get("type") == "GeometryCollection":
            parts = [safe_shape(x) for x in gj.get("geometries") or []
                     if x.get("type") in ("Polygon", "MultiPolygon")]
            g = union(parts)
        else:
            g = safe_shape(gj) if gj else None
        nr, title = (p.get("nr") or "").strip(), (p.get("name") or "").strip()
        name = " ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None
        status = (p.get("statusname") or "").strip() or None  # source wording, not reinterpreted
        add(f"delmenhorst-{p.get('id')}", g, name=name, municipality="Delmenhorst",
            status=status, stichtag=_past_date(p.get("rdate")),
            link=_clean_url(f"https://www.o-sp.de/delmenhorst/plan?pid={p.get('id')}&L1=2"),
            source=src)

    # Nordhorn: city ArcGIS MapServer (B-Pläne; Satzungen and other plans
    # as SO). Link = plan scan (TIFF), else the Begründung PDF.
    src = "Bebauungspläne & sonstige Satzungsgebiete Stadt Nordhorn"
    nh = json.loads((base / "nordhorn.json").read_text())
    for key in ("bplan", "satzung", "sonstige"):
        for f in nh.get(key) or []:
            p = f["properties"]
            nr = (p.get("PLAN_NR") or "").strip().replace("_", " ")
            title = (p.get("PLANNAME") or "").strip()
            name = " ".join(x for x in (nr, title) if x) or None
            fass = (p.get("FASSUNG") or "").strip()
            if name and fass and fass != "Urschrift":
                name = f"{name}, {fass}"
            docs = ([p.get("Doc_Plan_1"), p.get("Doc_Begr_1")] if key == "bplan"
                    else [p.get("Dokument")])
            link = next((u for u in (_clean_url((x or "").strip()) for x in docs) if u), None)
            add(f"nordhorn-{key}-{p.get('OBJECTID')}",
                safe_shape(f["geometry"]) if f.get("geometry") else None,
                plan_type="BP" if key == "bplan" else "SO", name=name, municipality="Nordhorn",
                status=(p.get("STAND") or "").strip() or None,
                stichtag=_past_date(ms_date(p.get("INKRAFT"))), link=link, source=src)

    # Wilhelmshaven: QGIS Server GetFeatureInfo (WKT, EPSG:25832). Name
    # BP<nr>_<UR|nAE|nvAE>: Urschrift, n-te (vereinfachte) Änderung.
    src = "Bebauungspläne Stadt Wilhelmshaven"
    for r in json.loads((base / "wilhelmshaven.json").read_text()):
        m = re.fullmatch(r"BP0*([0-9]+[A-Z]?)_(UR|(\d+)(v?)AE)", (r.get("Name") or "").strip())
        nr = m[1] if m else (r.get("BPlannummer") or "").strip()
        title = (r.get("Bezeichnung") or "").strip()
        title = "" if title == "NULL" else title
        name = " ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None
        if name and m and m[3]:
            name = f"{name}, {m[3]}. {'vereinfachte ' if m[4] else ''}Änderung"
        href = re.search(r'href="([^"]+)"', r.get("Plan") or "")
        link = _clean_url("https://service.wilhelmshaven.de" + href[1]) if href and href[1].startswith("/") else None
        g = to4326(shapely_wkt.loads(r["geometry"])) if r.get("geometry") else None
        add(f"wilhelmshaven-{r.get('id')}", g, name=name, municipality="Wilhelmshaven",
            stichtag=_past_date(de_date(r.get("Rechtkraftsdatum"))), link=link, source=src)

    # Emden: Stadtwerke Emden MapServer — WFS outlines (EPSG:25832) joined
    # with the WMS popup (plan number, Stadtteil, documents) at download.
    src = "Bebauungspläne Stadt Emden (Geoportal Emden)"
    em = json.loads((base / "emden.json").read_text())
    for pop in em["popups"]:
        f = em["features"][pop["index"]]
        g = safe_shape(f["geometry"]) if f.get("geometry") else None
        nr = (pop.get("number") or "").strip()
        part = re.sub(r"^\d+\s+", "", (pop.get("stadtteil") or "").strip())
        name = (f"B-Plan {nr}" + (f" ({part})" if part else "")) if nr else None
        docs = pop.get("docs") or []
        link = next((u for u in docs if "_BPlan" in u), docs[0] if docs else None)
        add(f"emden-{pop['index']}-{nr}", to4326(g) if g is not None else None, name=name,
            municipality="Emden", link=_clean_url(link), source=src)

    # Lingen (Ems): city ArcGIS Online layer. Link = the city's document
    # index page for the plan (from the Dokumente HTML snippet).
    src = "Bauleitplanung Stadt Lingen (Ems)"
    for f in json.loads((base / "lingen.geojson").read_text())["features"]:
        p = f["properties"]
        nr = re.sub(r"^Lin0*", "", (p.get("PLAN_NR") or "").strip())
        title = (p.get("PLANNAME") or "").strip()
        name = " ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None
        fass = (p.get("FASSUNG") or "").strip()
        if name and fass and fass != "Urschrift":
            name = f"{name}, {fass}"
        href = re.search(r"href='([^']+)'", p.get("Dokumente") or "")
        add(f"lingen-{p.get('OBJECTID')}",
            safe_shape(f["geometry"]) if f.get("geometry") else None,
            name=name, municipality="Lingen (Ems)", status=(p.get("STAND") or "").strip() or None,
            stichtag=_past_date(ms_date(p.get("INKRAFT"))),
            link=_clean_url(href[1]) if href else None, source=src)

    # Landkreis Leer: Bauleitplan-Geltungsbereiche of all member
    # municipalities (Stadt Leer included). PLANART B/VB/V+E/BI/BQ/BE are
    # Bebauungspläne; I/A/S/OBV (Innen-/Außenbereichs-, sonstige Satzungen,
    # örtliche Bauvorschriften) are SO.
    src = "Bauleitplanung im Landkreis Leer"
    lkleer_muni = {"Stadt Leer": "Leer (Ostfriesland)", "Stadt Weener": "Weener",
                   "Stadt Borkum": "Borkum"}
    for f in json.loads((base / "lkleer.geojson").read_text())["features"]:
        p = f["properties"]
        art = (p.get("PLANART") or "").strip()
        name = (p.get("PLANNAME") or "").strip() or None
        fass = (p.get("FASSUNG") or "").strip()
        if name and fass and fass not in ("Urschrift", "1. Ausfertigung"):
            name = f"{name}, {fass}"
        gem = (p.get("GEMEINDE") or "").strip()
        add(f"lkleer-{p.get('FID')}", safe_shape(f["geometry"]) if f.get("geometry") else None,
            plan_type="BP" if art in ("B", "VB", "V+E", "BI", "BQ", "BE") else "SO",
            name=name, municipality=lkleer_muni.get(gem, gem) or None,
            link=_clean_url((p.get("URKUNDE") or "").strip()), source=src)

    def muni_name(v):
        return re.sub(r",\s*(Stadt|Flecken|Gemeinde|Hansestadt)\s*$", "", (v or "").strip()) or None

    # MapSolution/ipsyscon Planauskunft schema: Verden (PDF under
    # gis.verden.de/dokumente/), Achim and Landkreis Helmstedt (their
    # document links are served only through the viewer's per-plan API,
    # which also returns case-worker contacts — not used, so no link).
    mapsol = (("verden", "Bauleitplanung Stadt Verden (Aller)", "https://gis.verden.de/dokumente/"),
              ("achim", "Planauskunft Stadt Achim", None),
              ("lkhelmstedt", "Planauskunft Landkreis Helmstedt", None))
    for key, src, docbase in mapsol:
        data = json.loads((base / f"{key}.json").read_text())
        for kind, feats in data.items():
            for f in feats:
                p = f["properties"]
                nr, title = (p.get("PLAN_NR") or "").strip(), (p.get("PLANNAME") or "").strip()
                name = title if nr == title else " ".join(x for x in (nr, title) if x) or None
                fass = (p.get("FASSUNG") or "").strip()
                if name and fass and fass not in ("Urschrift", "Ursprung"):
                    name = f"{name}, {fass}"
                urk = (p.get("URKUNDE") or "").strip().replace("\\", "/")
                add(f"{key}-{kind}-{p.get('OBJECTID')}",
                    safe_shape(f["geometry"]) if f.get("geometry") else None,
                    plan_type="BP" if kind == "bplan" else "SO", name=name,
                    municipality=muni_name(p.get("GEMEINDE")),
                    status=(p.get("STAND") or "").strip() or None,
                    stichtag=_past_date(ms_date(p.get("INKRAFT"))),
                    link=_clean_url(docbase + urk) if docbase and urk else None, source=src)

    # Landkreis Rotenburg (Wümme): outlines from LGV's MRH WFS copy (the
    # district's services withhold coordinates); PDF link from the district's
    # current record with the same internal id, else the MRH copy's link.
    src = "Bebauungspläne Landkreis Rotenburg (Wümme) (Geoportal Metropolregion Hamburg)"
    dist = json.loads((base / "lkrow.json").read_text())
    by_id = {r["properties"].get("INTERNALID"): r["properties"] for v in dist.values() for r in v}
    row_bp = {1000, 2000, 3000, 3100, 6000, 10000, 10001, 10002}
    for f in json.loads((base / "lkrow_mrh.geojson").read_text())["features"]:
        p = f["properties"]
        d = by_id.get(p.get("internalid")) or {}
        nr, title = (p.get("nummer") or "").strip(), (p.get("name") or "").strip()
        name = " ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None
        g = safe_shape(f["geometry"]) if f.get("geometry") else None
        add(f"lkrow-{p.get('internalid') or f.get('id')}", to4326(g) if g is not None else None,
            plan_type="BP" if p.get("planart") in row_bp else "SO", name=name,
            municipality=(p.get("stadt") or "").strip() or None,
            stichtag=_past_date(p.get("rechtsdatu")),
            link=_clean_url(d.get("RECHTSURL_I")) or _clean_url(p.get("internet")), source=src)

    # Landkreis Harburg: Kreis ArcGIS (MRH source). PLANART follows the
    # XPlanung codes; 9999/7000/4xxx/5000/8000 (sonstige, örtliche
    # Bauvorschriften, Satzungen) are SO, -1 (not set) stays BP as the layer
    # is the B-Plan layer. Link = Planzeichnung (Kreis PDF or municipal page).
    src = "Bebauungspläne Landkreis Harburg"
    hb_so = {9999, 7000, 4000, 4002, 40000, 40001, 40002, 5000, 8000}
    for f in json.loads((base / "lkharburg.json").read_text())["bplan"]:
        p = f["properties"]
        add(f"lkharburg-{p.get('OBJECTID')}",
            safe_shape(f["geometry"]) if f.get("geometry") else None,
            plan_type="SO" if p.get("PLANART") in hb_so else "BP",
            name=(p.get("NAME") or "").strip() or None, municipality=muni_name(p.get("STADT")),
            stichtag=_past_date(ms_date(p.get("RECHTSKRAFT"))),
            link=_clean_url((p.get("PLANZEICHNUNG") or "").strip()), source=src)

    # Landkreis Lüneburg member municipalities: MRH plan WFS (GML 3.2,
    # EPSG:25832); name, planart_text, gemeinde, rechtsdatum — no links.
    # Bebauungsplan/VEP/Entwurf are BP (Entwurf kept as status), the rest SO.
    from lxml import etree
    src = "Bauleitplanung Landkreis Lüneburg (MRH-Dienst)"
    for path in sorted((base / "lklg").glob("*.gml")):
        root = etree.parse(str(path)).getroot()
        for member in root.iter("{*}member"):
            feat = next(iter(member), None)
            if feat is None:
                continue
            vals = {local(c.tag): (c.text or "").strip() for c in feat}
            art = vals.get("planart_text") or ""
            title = re.sub(r"\s+", " ", vals.get("name") or "").strip()
            name = (f"B-Plan {title}" if art in ("Bebauungsplan", "Entwurf") and title.startswith("Nr")
                    else title) or None
            if name and art and art not in ("Bebauungsplan", "Entwurf") and art not in name:
                name = f"{name} ({art})"
            g = gml_geometry(feat)
            add(f"lklg-{feat.get('{http://www.opengis.net/gml/3.2}id')}",
                to4326(g) if g is not None else None,
                plan_type="BP" if art in ("Bebauungsplan", "VEP", "Entwurf") else "SO",
                name=name, municipality=vals.get("gemeinde") or None,
                status="Entwurf" if art == "Entwurf" else None,
                stichtag=_past_date(de_date(vals.get("rechtsdatum"))), source=src)

    add_more_ni_districts(out, geoms, add, safe_shape, union, to4326, muni_name, de_date, ms_date)

    # Landkreis Lüchow-Dannenberg: Kreis ArcGIS (MRH source); link = plan
    # scan, else the text PDF; "Dummie" placeholders dropped.
    src = "Bauleitplanung Landkreis Lüchow-Dannenberg"
    dn = json.loads((base / "lkdan.json").read_text())
    for kind, feats in dn.items():
        for f in feats:
            p = f["properties"]
            if kind == "bplan":
                nr, title = (p.get("BPlan_Nr") or "").strip(), (p.get("PlanName") or "").strip()
                name = " ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None
                is_bp = (p.get("Plan_Typ") or "") == "Bebauungsplan"
            else:
                name = " ".join(x for x in ((p.get("Satztyp") or "").strip(),
                                            (p.get("SatzNam") or "").strip().replace("_", " ")) if x) or None
                is_bp = False
            docs = [p.get("HLin_Pln"), p.get("HLin_Txt")]
            link = next((u for u in (_clean_url((x or "").strip()) for x in docs
                                     if x and "Dummie" not in x) if u), None)
            add(f"lkdan-{kind}-{p.get('OBJECTID')}",
                safe_shape(f["geometry"]) if f.get("geometry") else None,
                plan_type="BP" if is_bp else "SO", name=name,
                municipality=muni_name(p.get("Gemeinde")),
                stichtag=_past_date(ms_date(p.get("Inkraft"))), link=link, source=src)
    print(f"  NI: {len(geoms)} plans from further Region-Hannover towns and cities")
    return geoms


def add_more_ni_districts(out, geoms, add, safe_shape, union, to4326, muni_name, de_date,
                          ms_date) -> None:
    """Kreis-wide and GovConnect sources found 2026-11-30. Each source group
    is checked against everything loaded before it (IoU >= 0.6 → the same
    plan from another source → skipped), so overlapping Kreis/municipal
    services never double a plan. Order = preference."""
    import csv  # noqa: F401
    from shapely import wkt as shapely_wkt
    from shapely.ops import transform as shp_transform

    base = Path("downloads/bplan_03")
    stats = {}

    def group(label, records):
        """records: iterable of (src_id, geom, kwargs). Dedupe vs earlier groups."""
        skip = overlap_index(list(geoms)) if geoms else None
        n_add = n_dup = 0
        for src_id, g, kw in records:
            if g is not None and not g.is_empty:
                g = g if g.is_valid else g.buffer(0)
                if skip and skip(g):
                    n_dup += 1
                    continue
            before = len(geoms)
            add(src_id, g, **kw)
            n_add += len(geoms) - before
        stats[label] = (n_add, n_dup)

    def shp(f):
        return safe_shape(f["geometry"]) if f.get("geometry") else None

    def coded(fields, name, value):
        for f in fields:
            if f["name"] == name:
                for c in (f.get("domain") or {}).get("codedValues") or []:
                    if str(c["code"]) == str(value):
                        return c["name"]
        return None

    def link(u):
        return _clean_url((u or "").strip().replace("\\", "/")) if u else None

    def fass_name(name, fass, plain=("Urschrift", "Ursprung", "Original", "")):
        fass = (fass or "").strip()
        return f"{name}, {fass}" if name and fass not in plain and fass not in name else name

    # Landkreis Osterholz (whole Kreis; PLANMANAGER schema).
    d = json.loads((base / "lkohz.json").read_text())

    def ohz():
        for kind, pre in (("bplan", "PLANMANAGER_B"), ("satzung", "PLANMANAGER_S")):
            for f in d[kind]:
                p = {k.split(".", 1)[-1]: v for k, v in f["properties"].items()}
                nr, title = (p.get("PLAN_NR") or "").strip(), (p.get("PLANNAME") or "").strip()
                name = fass_name(" ".join(x for x in (nr.replace("_", " "), title) if x) or None,
                                 p.get("FASSUNG"))
                doc = p.get("URKUNDE") if str(p.get("URKUNDE") or "").startswith("http") else p.get("Datei")
                if doc and "Vorlage" in doc:
                    doc = None
                yield (f"lkohz-{kind}-{p.get('PLANFASSID') or p.get('OBJECTID')}", shp(f),
                       dict(plan_type="BP" if kind == "bplan" else "SO", name=name,
                            municipality=muni_name(p.get("GEMEINDE")),
                            status=(p.get("STAND") or "").strip() or None,
                            stichtag=_past_date(ms_date(p.get("INKRAFT"))), link=link(doc),
                            source="Bebauungspläne Landkreis Osterholz"))
    group("Landkreis Osterholz", ohz())

    # Landkreis Hildesheim (Kreis municipalities; INTPLANART 3/4/6/7/8 = Satzungen etc.).
    d = json.loads((base / "lkhildesheim.json").read_text())

    def hi():
        for kind, v in d.items():
            for f in v["features"]:
                p = f["properties"]
                nr, title = (p.get("NUMMER") or "").strip(), (p.get("NAME") or "").strip()
                art = int(p.get("INTPLANART") or 0)
                name = fass_name(" ".join(x for x in (f"B-Plan {nr}" if nr and art not in (3, 4, 6, 7, 8) else nr, title) if x) or None,
                                 (p.get("FASSUNG") or "").replace("Aenderung", "Änderung"))
                yield (f"lkhildesheim-{kind}-{p.get('OBJECTID')}", shp(f),
                       dict(plan_type="SO" if art in (3, 4, 6, 7, 8) else "BP", name=name,
                            municipality=(p.get("STADT") or "").strip() or None,
                            stichtag=_past_date(ms_date(p.get("RECHTDATUM"))),
                            link=link(p.get("RECHTSURL")), source="Bauleitplanung Landkreis Hildesheim"))
    group("Landkreis Hildesheim", hi())

    # Landkreis Wolfenbüttel municipalities (Stadt WF loaded earlier).
    d = json.loads((base / "lkwf.json").read_text())

    def wf():
        for f in d["plan"]["features"]:
            p = f["properties"]
            nr, title = (p.get("PlanNr") or "").strip(), (p.get("Planbezeichnung") or "").strip()
            gem = re.sub(r"^(BP|SG)\s+", "", (p.get("Samtgemeinde") or p.get("Gemeinde") or "").strip()) or None
            datei = (p.get("Dateiname") or "").strip()
            ext = (p.get("SatzungEndung") or "").strip() or ".pdf"
            satz = "30" not in (p.get("Verfahrensstand") or "")
            yield (f"lkwf-{p.get('OBJECTID')}", shp(f),
                   dict(plan_type="SO" if satz else "BP",
                        name=" ".join(x for x in (f"B-Plan {nr}" if nr and not satz else nr, title) if x) or None,
                        municipality=gem, status=(p.get("Verfahrensstand_") or "").strip() or None,
                        link=link(f"https://geoportal.lkwf.de/Dokumente/doku/{datei}_1{ext}") if datei else None,
                        source="Bebauungspläne Landkreis Wolfenbüttel"))
    group("Landkreis Wolfenbüttel", wf())

    # Landkreis Nienburg/Weser (all 36 municipalities; XPlanung-coded fields).
    d = json.loads((base / "lknienburg.json").read_text())

    def nien():
        for kind, v in d.items():
            for f in v["features"]:
                p = f["properties"]
                art = str(p.get("planArt") or "")
                nr, title = (p.get("nummer") or "").strip(), (p.get("name") or "").strip()
                rs = coded(v["fields"], "rechtsstand", p.get("rechtsstand"))
                yield (f"lknienburg-{kind}-{p.get('OBJECTID')}", shp(f),
                       dict(plan_type="BP" if art in ("1000", "10000", "10001", "10002", "3000", "3100") else "SO",
                            name=" ".join(x for x in (f"B-Plan {nr}" if nr and nr != "0" and kind == "bplan" else "", title) if x) or None,
                            municipality=muni_name(coded(v["fields"], "gemeindeName", p.get("gemeindeName"))),
                            status=rs, stichtag=_past_date(ms_date(p.get("inkrafttretensDatum"))),
                            link=link(p.get("refRechtsplan")), source="Bebauungspläne Landkreis Nienburg/Weser"))
    group("Landkreis Nienburg", nien())

    # Landkreis Hameln-Pyrmont (Kreis municipalities; Stadt Hameln loaded earlier).
    d = json.loads((base / "lkhamelnpyrmont.json").read_text())

    def hmp():
        for kind, v in d.items():
            for f in v["features"]:
                p = f["properties"]
                yield (f"lkhmp-{kind}-{p.get('OBJECTID')}", shp(f),
                       dict(plan_type="BP" if kind == "bplan" else "SO",
                            name=fass_name(" ".join(x for x in ((p.get("PLAN_NR") or "").strip().replace("_", " "),
                                                                 (p.get("PLANNAME") or "").strip()) if x) or None,
                                           p.get("FASSUNG")),
                            municipality=muni_name(p.get("GEMEINDE")),
                            stichtag=_past_date(ms_date(p.get("INKRAFT"))),
                            link=link(p.get("I_Linkage") or p.get("I_LINKAGE")),
                            source="Planauskunft Landkreis Hameln-Pyrmont"))
    group("Landkreis Hameln-Pyrmont", hmp())

    # Landkreis Holzminden (all 6 municipalities); PDF per the Kreis web map.
    d = json.loads((base / "lkholzminden.json").read_text())

    def hol():
        for i, f in enumerate(d["bplan"]["features"]):
            p = f["properties"]
            nr, title = (p.get("NR") or "").strip(), (p.get("NAME") or "").strip()
            kom, pdf = (p.get("Kommune") or "").strip(), (p.get("Planname") or "").strip()
            yield (f"lkholzminden-{kom}-{nr}-{i}", shp(f),
                   dict(name=" ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None,
                        municipality=kom or None, stichtag=_past_date(ms_date(p.get("Rkraft"))),
                        link=link(f"https://gis.landkreis-holzminden.de/Dokumente/B-Plan/{kom}/{pdf}") if kom and pdf else None,
                        source="Bebauungspläne Landkreis Holzminden"))
    group("Landkreis Holzminden", hol())

    # Stadt Northeim (city + Ortsteile; ArcGIS Online).
    d = json.loads((base / "northeim.json").read_text())

    def nom():
        for f in d["bplan"]["features"]:
            p = f["properties"]
            urk = (p.get("URKUNDE") or "").strip()
            yield (f"northeim-{p.get('OBJECTID')}", shp(f),
                   dict(plan_type="BP" if (p.get("PLANART") or "B") in ("B", "VB", "E") else "SO",
                        name=fass_name(" ".join(x for x in ((p.get("PLAN_NR") or "").strip(), (p.get("PLANNAME") or "").strip()) if x) or None,
                                       p.get("FASSUNG")),
                        municipality="Northeim", status=(p.get("STAND") or "").strip() or None,
                        stichtag=_past_date(ms_date(p.get("INKRAFT"))),
                        link=link("https://gis.northeim.de/arcgis_online/bebauungsplaene/static/dokumente/" + urk) if urk else None,
                        source="Bauleitplan-Auskunft Stadt Northeim"))
    group("Stadt Northeim", nom())

    # Landkreis Goslar (Kreis municipalities; Stadt Goslar duplicates are dropped).
    d = json.loads((base / "lkgoslar.json").read_text())

    def gs():
        for kind, v in d.items():
            for f in v["features"]:
                p = f["properties"]
                urk = (p.get("URKUNDE") or "").strip()
                yield (f"lkgoslar-{kind}-{p.get('OBJECTID')}", shp(f),
                       dict(plan_type="BP" if kind == "bplan" else "SO",
                            name=fass_name(" ".join(x for x in ((p.get("PLAN_NR") or "").strip(), (p.get("PLANNAME") or "").strip()) if x) or None,
                                           p.get("FASSUNG")),
                            municipality=muni_name(re.sub(r",.*$", "", p.get("GEMEINDE") or "")),
                            status=(p.get("STAND") or "").strip() or None,
                            stichtag=_past_date(ms_date(p.get("INKRAFT"))),
                            link=link("https://webgis.landkreis-goslar.de/dokumente/" + urk) if urk else None,
                            source="Bebauungspläne Landkreis Goslar"))
    group("Landkreis Goslar", gs())

    # Heidekreis (all 11 (Samt)Gemeinden). Some Kreis PDF links are dead
    # upstream; they are kept as published.
    d = json.loads((base / "heidekreis.json").read_text())

    def hk():
        for f in d["bplan"]["features"]:
            p = f["properties"]
            tech = (p.get("BPL_BEZEICHNUNG_TECH") or "").strip()
            name = re.sub(r"\s*\((Urschrift\s*)?FNR:\s*\d+\)\s*$", "", (p.get("BPL_BEZEICHNUNG") or "").strip())
            yield (f"heidekreis-{tech}-{p.get('BPL_RECHT_DAT')}", shp(f),
                   dict(name=name or tech or None, municipality=(p.get("BPL_STADT_GEM") or "").strip() or None,
                        status=(p.get("BPL_STATUS") or "").strip() or None,
                        stichtag=_past_date(ms_date(p.get("BPL_RECHT_DAT"))), link=link(p.get("URL")),
                        source="Bebauungspläne Landkreis Heidekreis"))
    group("Heidekreis", hk())

    # Landkreis Aurich (all 15 municipalities): number + type only.
    d = json.loads((base / "lkaurich.geojson").read_text())

    def aur():
        for f in d["features"]:
            p = f["properties"]
            art, nr = (p.get("ART") or "").strip(), (p.get("NR") or "").strip()
            is_bp = art.startswith("Bebauungsplan") or art.startswith("Vorhaben")
            yield (f"lkaurich-{p.get('OBJECTID')}", shp(f),
                   dict(plan_type="BP" if is_bp else "SO",
                        name=" ".join(x for x in (art or "Plan", f"Nr. {nr}" if nr else "") if x) or None,
                        municipality=(p.get("Gemeinde") or "").strip() or None,
                        status=(p.get("STATUS") or "").strip() or None,
                        source="Bauleitplanung Landkreis Aurich"))
    group("Landkreis Aurich", aur())

    # Grafschaft Bentheim: Kreis layer (Bad Bentheim, Neuenhaus, Wietmarschen),
    # then the per-Gemeinde services for the other member municipalities.
    d = json.loads((base / "grafschaft.json").read_text())

    def gb_kreis():
        for f in d["kreis"]["features"]:
            p = f["properties"]
            yield (f"grafschaft-{p.get('OBJECTID')}", shp(f),
                   dict(plan_type="BP" if (p.get("PLANART") or "B") in ("B", "VB", "E") else "SO",
                        name=fass_name(" ".join(x for x in ((p.get("PLAN_NR") or "").strip(), (p.get("PLANNAME") or "").strip()) if x) or None,
                                       (p.get("FASSUNG") or "").strip()),
                        municipality=muni_name(p.get("GEMEINDE")), status=(p.get("STAND") or "").strip() or None,
                        stichtag=_past_date(ms_date(p.get("INKRAFT"))), link=link(p.get("URL")),
                        source="Geltungsbereiche Bauleitplanung Landkreis Grafschaft Bentheim"))
    group("Grafschaft Bentheim (Kreis)", gb_kreis())

    def gb_gem():
        for code, v in d.items():
            if code == "kreis":
                continue
            for f in v["features"]:
                p = f["properties"]
                nr, title = str(p.get("Plan_Nr") or "").strip(), str(p.get("Name_des_Plans") or "").strip()
                yield (f"grafschaft-{code}-{p.get('OBJECTID')}", shp(f),
                       dict(plan_type="BP" if str(p.get("Art") or "") not in ("S", "I", "A", "O") else "SO",
                            name=fass_name(" ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None,
                                           str(p.get("Fassung") or "")),
                            municipality=str(p.get("Gemeinde") or "").strip() or None,
                            status=str(p.get("Stand") or "").strip() or None,
                            stichtag=_past_date(ms_date(p.get("Inkrafttreten_Wirksamkeit"))),
                            source="Bebauungspläne Landkreis Grafschaft Bentheim (Gemeinden)"))
    group("Grafschaft Bentheim (Gemeinden)", gb_gem())

    # Meppen: city ArcGIS; RechstkraftStatus coded (7 = aufgehoben, 3/4/34/35 = Satzungen …).
    d = json.loads((base / "meppen.json").read_text())

    def mep():
        for f in d["features"]:
            p = f["properties"]
            st = p.get("RechstkraftStatus")
            fass = coded(d["fields"], "FassungNr", p.get("FassungNr"))
            nr = (p.get("BPlan") or p.get("BPlanNr") or "").strip()
            name = fass_name(" ".join(x for x in (f"B-Plan {nr}" if nr else "", (p.get("BPlanBez") or "").strip()) if x) or None,
                             fass if fass not in ("-",) else "")
            yield (f"meppen-{p.get('OBJECTID')}", shp(f),
                   dict(plan_type="BP" if st in (1, 2, 5, 6, 8) else "SO", name=name, municipality="Meppen",
                        status=coded(d["fields"], "RechstkraftStatus", st),
                        stichtag=_past_date(ms_date(p.get("RechtskraftSeit"))), link=link(p.get("URL_Datei")),
                        source="Bebauungspläne Stadt Meppen"))
    group("Meppen", mep())

    # Twist (Emsland): ipsyscon hosting, PDFs under dokumente_twist/.
    d = json.loads((base / "twist.json").read_text())

    def tw():
        for kind, v in d.items():
            for f in v["features"]:
                p = f["properties"]
                urk = (p.get("URKUNDE") or "").strip()
                yield (f"twist-{kind}-{p.get('OBJECTID')}", shp(f),
                       dict(plan_type="BP" if kind == "bplan" else "SO",
                            name=fass_name(" ".join(x for x in ((p.get("PLAN_NR") or "").strip(), (p.get("PLANNAME") or "").strip()) if x) or None,
                                           p.get("FASSUNG")),
                            municipality="Twist", status=(p.get("STAND") or "").strip() or None,
                            stichtag=_past_date(ms_date(p.get("INKRAFT"))),
                            link=link("https://hosting.ipsyscon.de/dokumente_twist/" + urk) if urk else None,
                            source="Bauleitplanung Gemeinde Twist"))
    group("Twist", tw())

    # Papenburg: MapServer WFS (GML, EPSG:25832); link = plan archive (ZIP).
    from lxml import etree

    def pap():
        for typ in ("BPlan", "Aenderungen", "Aufstellung"):
            root = etree.parse(str(base / "papenburg" / f"{typ}.gml")).getroot()
            for i, member in enumerate(root.iter("{*}member")):
                feat = next(iter(member), None)
                if feat is None:
                    continue
                v = {local(c.tag): (c.text or "").strip() for c in feat}
                g = gml_geometry(feat)
                nr, title = v.get("nummer") or "", v.get("bezeichnung") or ""
                yield (f"papenburg-{typ}-{nr or i}", to4326(g) if g is not None else None,
                       dict(name=" ".join(x for x in (f"B-Plan {nr}" if nr else "", title) if x) or None,
                            municipality="Papenburg", status="im Verfahren" if typ == "Aufstellung" else None,
                            stichtag=_past_date(de_date(v.get("rechtsverbindlich"))), link=link(v.get("plan")),
                            source="Bebauungspläne Stadt Papenburg, dl-de/zero-2.0"))
    group("Papenburg", pap())

    # GovConnect collections (dl-de/zero-2.0); many duplicate sources above
    # (Celle, Langenhagen, Leer, Helmstedt, Osterholz…) and are dropped by geometry.
    def gc():
        swap = lambda x, y, z=None: (y, x)  # noqa: E731 — KDO CSV WKT is lat,lon
        for path in sorted((base / "govconnect").glob("*.json")):
            c = json.loads(path.read_text())
            stem = re.split(r"\s+-\s+|\s+nach\s+|\s+in\s+(?:INSPIRE|XPlan)", c["title"])[0]
            muni = re.sub(r"^.*?\b(?:der|Stadt)\s+(?:Gemeinde|Stadt|Samtgemeinde)?\s*", "", stem).strip() or None
            satz = c["title"].startswith("Satzungen")
            src = f"{stem.strip()} (GovConnect), dl-de/zero-2.0"
            key = path.stem[:40]
            if c["typename"] == "ogr:kdo_planung":
                for r in c["rows"]:
                    wk = r.get("geometryProperty") or ""
                    try:
                        g = shp_transform(swap, shapely_wkt.loads(wk)) if wk else None
                    except Exception:  # noqa: BLE001 — malformed WKT: skip, never repair
                        g = None
                    nr = (r.get("Plannummer") or r.get("Plannnummer") or "").strip()
                    title = (r.get("Planname") or "").strip()
                    yield (f"gc-{key}-{r.get('fid')}", g,
                           dict(plan_type="SO" if satz or "Satzung" in (r.get("Planart") or "") else "BP",
                                name=fass_name(" ".join(x for x in (f"B-Plan {nr}" if nr and not satz else nr, title) if x) or (r.get("name") or "").strip() or None,
                                               r.get("Fassung")),
                                municipality=re.sub(r"^(Gemeinde|Stadt|Samtgemeinde)\s+", "", (r.get("Gemeinde") or "").strip()) or muni,
                                status=(r.get("Stand") or "").replace("ae", "ä").strip() or None,
                                stichtag=_past_date(r.get("Inkraft")), link=link(r.get("Urkunde")), source=src))
            elif c["typename"] == "xplan:BP_Plan":
                for f in c["features"]:
                    p = f["properties"]
                    refs = [x.get("XP_SpezExterneReferenz") or {} for x in p.get("externeReferenz") or [] if isinstance(x, dict)]
                    doc = next((x.get("referenzURL") for x in refs if "Urkunde" in (x.get("referenzName") or "")), None) \
                        or next((x.get("referenzURL") for x in refs if x.get("referenzURL")), None)
                    gm = ((p.get("gemeinde") or {}).get("XP_Gemeinde") or {}).get("gemeindeName") if isinstance(p.get("gemeinde"), dict) else None
                    art = str(p.get("planArt") or "")
                    yield (f"gc-{key}-{f.get('id') or p.get('internalId') or p.get('name')}", shp(f),
                           dict(plan_type="BP" if art in ("1000", "10000", "10001", "10002", "3000", "3100", "") and not satz else "SO",
                                name=(p.get("name") or "").strip() or (p.get("nummer") or "").strip() or None,
                                municipality=gm or muni,
                                status={"4000": "in Kraft", "4500": "teilweise untergegangen", "5000": "untergegangen"}.get(str(p.get("rechtsstand") or "")),
                                stichtag=_past_date(p.get("inkrafttretensDatum")), link=link(doc), source=src))
            else:  # plu:SpatialPlan
                for f in c["features"]:
                    p = f["properties"]
                    title = (p.get("officialTitle") or "").strip()
                    step = ((p.get("processStepGeneral") or {}).get("href") or "").rsplit("/", 1)[-1]
                    yield (f"gc-{key}-{((p.get('inspireId') or {}).get('Identifier') or {}).get('localId') or title}", shp(f),
                           dict(plan_type="SO" if satz else "BP", name=title or (p.get("alternativeTitle") or None),
                                municipality=muni, status={"legalForce": "in Kraft"}.get(step, step or None),
                                stichtag=_past_date(p.get("validFrom")), source=src))
    group("GovConnect", gc())

    # RIWA GeoServer (vianovis B-Pläne): LK Cloppenburg, Vechta, Ammerland,
    # Friesland, Oldenburg and more; EPSG:25832. Ammerland/LK Oldenburg plans
    # that GovConnect already supplied are dropped as duplicates.
    rw = json.loads((base / "riwa.json").read_text())

    def riwa():
        for r in rw:
            g = safe_shape(r["geometry"]) if r.get("geometry") else None
            art = r.get("art") or ""
            files = r.get("files") or []
            doc = next((x["url"] for x in files if "Gesamt" in x["label"] or "Plan" in x["label"]), None) \
                or next((x["url"] for x in files if "Begründung" not in x["label"]), None)
            yield (f"riwa-{r.get('id')}", to4326(g) if g is not None else None,
                   dict(plan_type="BP" if "BPlan" in art else "SO",
                        name=(r.get("bezeichnung") or r.get("nr_gmd") or "").strip() or None,
                        municipality=(r.get("gemeinde") or "").strip() or None,
                        status=re.sub(r"\s*\(.*\)\s*$", "", r.get("status") or "").strip() or None,
                        stichtag=_past_date(de_date(r.get("datum"))), link=link(doc),
                        source="Bebauungspläne (RIWA GIS / vianovis), Gemeinden in LK Cloppenburg, Vechta, Ammerland, Friesland, Oldenburg"))
    group("RIWA", riwa())

    # Landkreis Cuxhaven: attributes (GetFeatureInfo) joined on InternalID to
    # the DXF outlines (one DXF layer per InternalID, closed LWPOLYLINE rings
    # in EPSG:25832; rings combined even-odd so holes stay holes). Stadt
    # Cuxhaven duplicates of the city's own layer are dropped.
    from shapely.geometry import Polygon as ShpPolygon
    rings: dict = {}
    lines = (base / "lkcux.dxf").read_text(encoding="utf-8", errors="replace").splitlines()
    ent = layer = None
    pts: list = []
    x = None

    def flush():
        if ent == "LWPOLYLINE" and layer and len(pts) >= 3:
            rings.setdefault(layer, []).append(list(pts))
    for code, val in zip(lines[0::2], lines[1::2]):
        code, val = code.strip(), val.strip()
        if code == "0":
            flush()
            ent, layer, pts, x = val, None, [], None
        elif ent == "LWPOLYLINE":
            if code == "8":
                layer = val
            elif code == "10":
                x = float(val)
            elif code == "20" and x is not None:
                pts.append((x, float(val)))
                x = None
    flush()

    def ring_geom(rs):
        g = None
        for r in rs:
            try:
                p = ShpPolygon(r)
                p = p if p.is_valid else p.buffer(0)
            except Exception:  # noqa: BLE001
                continue
            g = p if g is None else g.symmetric_difference(p)
        return g
    cux_bp = {"1000", "10000", "10001", "10002", "3000", "3100", "2000", "6000"}

    def cux():
        for p in json.loads((base / "lkcux_attrs.json").read_text()):
            iid = (p.get("InternalID") or "").strip()
            g = ring_geom(rings.get(iid) or [])
            art = str(p.get("PlanArt") or "")
            nr, title = str(p.get("Nummer") or "").strip(), str(p.get("Name") or "").strip()
            yield (f"lkcux-{iid}", to4326(g) if g is not None else None,
                   dict(plan_type="BP" if art in cux_bp else "SO",
                        name=" ".join(x for x in (f"B-Plan {nr}" if nr and art in cux_bp else nr, title) if x) or None,
                        municipality=muni_name(re.sub(r",\s*(Stadt|Flecken)$", "", p.get("Stadt") or "")),
                        stichtag=_past_date(de_date(p.get("RechtsDatum"))), link=link(p.get("ReferenzURL")),
                        source="Bebauungspläne Landkreis Cuxhaven (cuxland-gis)"))
    group("Landkreis Cuxhaven", cux())

    # Landkreis Diepholz Kreis layer last: fills municipalities GovConnect lacks
    # (no public document base for its URKUNDE paths → no links).
    d = json.loads((base / "lkdiepholz.json").read_text())

    def dh():
        for kind, v in d.items():
            for f in v["features"]:
                p = f["properties"]
                yield (f"lkdiepholz-{kind}-{p.get('OBJECTID')}", shp(f),
                       dict(plan_type="BP" if kind == "bplan" else "SO",
                            name=fass_name(" ".join(x for x in ((p.get("PLAN_NR") or "").strip(), (p.get("PLANNAME") or "").strip()) if x) or None,
                                           p.get("FASSUNG")),
                            municipality=muni_name(p.get("GEMEINDE")), status=(p.get("STAND") or "").strip() or None,
                            stichtag=_past_date(ms_date(p.get("INKRAFT"))), source="Planauskunft Landkreis Diepholz"))
    group("Landkreis Diepholz", dh())
    for k, (a, dup) in stats.items():
        print(f"  NI {k}: {a} added, {dup} duplicates of earlier sources skipped")


def run_ni(out: Out) -> None:
    """Niedersachsen: no statewide service — the Landeshauptstadt Hannover
    from its own viewer, Langenhagen/Garbsen/Lehrte from their municipal
    services, then Minonexus' compilation of ~100 municipal/Kreis sources
    (outlines only) for everything else."""
    rich = add_hannover(out) + add_region_hannover(out) + add_more_ni(out)
    n = add_mino(out, "ni", skip=overlap_index(rich) if rich else None)
    print(f"  NI: {n} Minonexus duplicates of named plans dropped")


def _any_date(v) -> str | None:
    """Epoch ms (number or numeric string), dd.mm.yyyy, YYYY-MM-DD[...] or
    YYYYMMDD → ISO date; anything else None (past-date check applied)."""
    if v is None:
        return None
    s = str(v).strip()
    if re.fullmatch(r"-?\d{9,}", s):
        try:
            return _past_date(datetime.utcfromtimestamp(int(s) / 1000).date().isoformat())
        except (OverflowError, OSError, ValueError):
            return None
    m = re.fullmatch(r"(\d{1,2})\.(\d{1,2})\.(\d{4})", s)
    if m:
        return _past_date(f"{m[3]}-{int(m[2]):02d}-{int(m[1]):02d}")
    m = re.match(r"(\d{4})-(\d{2})-(\d{2})", s)
    if m:
        return _past_date(m.group(0))
    m = re.fullmatch(r"(\d{4})(\d{2})(\d{2})", s)
    if m:
        return _past_date(f"{m[1]}-{m[2]}-{m[3]}")
    return None


def _http(u) -> str | None:
    u = str(u or "").strip().replace("\\", "/")
    return _clean_url(u) if u.lower().startswith("http") else None


def add_he(out: Out) -> list:
    """Hessen municipal / Kreis / Regionalverband sources (2026-11-30). Each
    source group is checked against everything loaded before it (IoU ≥ 0.6).
    Returns the geometries (for the Minonexus dedupe)."""
    from shapely.geometry import shape

    base = Path("downloads/bplan_06")
    geoms: list = []
    to4326 = transformer(25832)
    stats = {}

    def s(p, *keys):
        for k in keys:
            v = p.get(k)
            if v not in (None, "", " ", "None"):
                return str(v).strip()
        return ""

    def nm(*parts):
        return " ".join(x for x in parts if x) or None

    def group(label, recs):
        skip = overlap_index(list(geoms)) if geoms else None
        n = dup = 0
        for src_id, g, kw in recs:
            if g is None or g.is_empty:
                out.skipped += 1
                continue
            g = g if g.is_valid else g.buffer(0)
            if skip and skip(g):
                dup += 1
                continue
            kw.setdefault("plan_type", "BP")
            if out.add_plan(src_id, g, level="boundary", **kw):
                geoms.append(g)
                n += 1
        stats[label] = (n, dup)

    def feats(key):
        path = base / f"{key}.json"
        if not path.exists():
            return
        for kind, v in json.loads(path.read_text()).items():
            proj = v.get("crs") == "EPSG:25832"
            for i, f in enumerate(v["features"]):
                try:
                    g = shape(f["geometry"]) if f.get("geometry") else None
                except Exception:  # noqa: BLE001
                    g = None
                if g is not None and proj:
                    g = to4326(g)
                yield kind, i, f.get("properties") or {}, g

    so_words = re.compile(r"(?i)satzung|veränderungssperre|abrund|ergänzung|einbeziehung|außenbereich|aussenbereich|klarstellung|vorkaufs")

    # (key, municipality or field, mapping fn p -> dict)
    specs = {
        "frankfurt": ("Frankfurt am Main", lambda p, k: dict(
            name=nm(s(p, "projekt_nr"), s(p, "titel")), status=s(p, "status") or None,
            stichtag=_any_date(p.get("inkrafttreten")), link=_http(p.get("link_planas")),
            source="Bebauungspläne Frankfurt am Main (planAS), dl-de/by-2.0")),
        "wiesbaden": ("Wiesbaden", lambda p, k: dict(
            name=s(p, "name") or None, status=s(p, "vschrittaktuell") or None,
            stichtag=_any_date(p.get("rechtskraft_datum")), link=_http(p.get("url")),
            source="Bauleitpläne Landeshauptstadt Wiesbaden (o-sp.de), dl-de/by-2.0")),
        "darmstadt": ("Darmstadt", lambda p, k: dict(
            name=nm("B-Plan", s(p, "bpl_name")) if s(p, "bpl_name") else None,
            status="rechtskräftig" if s(p, "rechtskraeftig") == "Ja" else ("im Verfahren" if s(p, "im_verfahren") == "Ja" else None),
            stichtag=_any_date(p.get("bekanntgemacht")), link=_http(p.get("pdf")),
            source="Bebauungspläne Wissenschaftsstadt Darmstadt")),
        "rodgau": ("Rodgau", lambda p, k: dict(
            name=nm(s(p, "name_a"), s(p, "name")), plan_type="SO" if so_words.search(s(p, "typ", "art")) else "BP",
            stichtag=_any_date(p.get("rechtskr")), source="Bebauungspläne Stadt Rodgau, dl-de/by-2.0")),
        "kassel": (None, lambda p, k: dict(
            name=nm(s(p, "Name_Inter"), s(p, "Name")) if k != "lk" else s(p, "Name") or None,
            municipality="Kassel" if k != "lk" else s(p, "GEMNAME") or None,
            status=s(p, "BPlan_Art") or None, stichtag=_any_date(p.get("Datum")),
            link=_http(p.get("PDF_KS") or p.get("PDF")),
            source="Bebauungspläne Stadt und Landkreis Kassel")),
        "rvfrm": (None, lambda p, k: dict(
            name=s(p, "NAME") or None, municipality=s(p, "GEMEINDE") or None,
            plan_type="SO" if so_words.search(s(p, "TYP")) else "BP",
            stichtag=_any_date(p.get("RECHTSKR")), link=_http(p.get("PLAN_GES")),
            source="Bauleitplanung Regionalverband FrankfurtRheinMain")),
        "giessen": ("Gießen", lambda p, k: dict(
            name=nm(s(p, "plannummer"), s(p, "planname").replace("_", " ")), status=s(p, "int_status") or None,
            stichtag=_any_date(p.get("rechtskraftseit")), link=_http(p.get("planurkunde")),
            source="Bebauungspläne Universitätsstadt Gießen")),
        "hanau": ("Hanau", lambda p, k: dict(
            name=s(p, "NAME") or None, plan_type="SO" if so_words.search(s(p, "TYP")) else "BP",
            stichtag=_any_date(p.get("RECHTSKR")), link=_http(p.get("PLANZEICHN")),
            source="Geltungsbereiche Bebauungspläne Stadt Hanau")),
        "fulda": ("Fulda", lambda p, k: dict(
            name=nm(s(p, "PLAN_NR"), s(p, "NAME")), stichtag=_any_date(p.get("DAT_RECHT")),
            link=_http(p.get("Dokument")), source="Bebauungspläne Stadt Fulda")),
        "herborn": ("Herborn", lambda p, k: dict(
            name=s(p, "Name_neu", "PLANNAME") or None, stichtag=_any_date(p.get("GEHNEMIGUN")),
            source="Bebauungspläne Stadt Herborn")),
        "asslar": ("Aßlar", lambda p, k: dict(
            name=nm(s(p, "BPKEY"), s(p, "NAME")), source="Bebauungspläne Stadt Aßlar")),
        "huettenberg": ("Hüttenberg", lambda p, k: dict(
            name=nm(s(p, "BPNR"), s(p, "BPTITEL")), plan_type="SO" if "Satz" in s(p, "PLANART") else "BP",
            stichtag=_any_date(p.get("Datum_Recht") or p.get("Rechtskraf")), link=_http(p.get("HYPERLINK")),
            source="Bebauungspläne Gemeinde Hüttenberg")),
        "sinn": ("Sinn", lambda p, k: dict(
            name=nm(s(p, "PLAN_BEZ"), s(p, "Planart") if "Änderung" in s(p, "Planart") else ""),
            source="Bebauungspläne Gemeinde Sinn")),
        "eschenburg": ("Eschenburg", lambda p, k: dict(
            name=s(p, "B_PLAN") or None, stichtag=_any_date(p.get("RE_KRAFT")),
            link=_http((s(p, "DATEIPFAD").rstrip("/") + "/" + s(p, "DATEINAME")) if s(p, "DATEIPFAD").startswith("http") and s(p, "DATEINAME") else ""),
            source="Bebauungspläne Gemeinde Eschenburg")),
        "schoeffengrund": ("Schöffengrund", lambda p, k: dict(
            name=s(p, "name") or None, plan_type="SO" if "Satz" in s(p, "typ") else "BP",
            stichtag=_any_date(p.get("dat_ink1")), source="Bebauungspläne Gemeinde Schöffengrund")),
        "gernsheim": ("Gernsheim", lambda p, k: dict(
            name=nm(s(p, "PLAN_NR"), s(p, "PLANNAME")), stichtag=_any_date(p.get("DATUM_RECH")),
            source="Bebauungspläne Stadt Gernsheim")),
        "stadtallendorf": ("Stadtallendorf", lambda p, k: dict(
            name=s(p, "Bezeichnng") or nm(s(p, "Plan_Nr"), s(p, "Name")),
            stichtag=_any_date(p.get("Rechtskr")), source="Bebauungspläne Stadt Stadtallendorf")),
        "wetterau": (None, lambda p, k: dict(
            name=nm(s(p, "NAME_A") if s(p, "NAME_A") != s(p, "NAME") else "", s(p, "NAME")),
            municipality=s(p, "GEMEINDE") or None,
            plan_type="SO" if so_words.search(s(p, "TYP", "ART")) else "BP",
            status=s(p, "WK_GUELTIG") or None, stichtag=_any_date(p.get("RECHTSKR") or p.get("WK_RECHTKR")),
            link=_http(p.get("PLAN_GES")), source="Bebauungspläne Wetteraukreis")),
    }
    for key, (muni, fn) in specs.items():
        def recs(key=key, muni=muni, fn=fn):
            for kind, i, p, g in feats(key):
                kw = fn(p, kind)
                kw.setdefault("municipality", muni)
                yield f"he-{key}-{kind}-{p.get('OBJECTID') or p.get('FID') or p.get('lokal_id') or p.get('planid') or i}", g, kw
        group(key, recs())

    add_he_gml(base, group, to4326, s, nm, so_words, stats)
    for k, (a, dup) in stats.items():
        print(f"  HE {k}: {a} added, {dup} duplicates skipped")
    return geoms


def add_he_gml(base, group, to4326, s, nm, so_words, stats) -> None:
    """GML WFS families: Landkreis Fulda, GDI-Südhessen (ft1:Planung),
    Nordhessen / Vogelsberg / Marburg-Biedenkopf per-Gemeinde services."""
    from lxml import etree
    gdir = base / "gml"
    if not gdir.exists():
        return
    fams: dict = {}
    for path in sorted(gdir.glob("*.gml")):
        fams.setdefault(path.name.split("_", 1)[0], []).append(path)
    pd = re.compile(r"(?i)sachbearb|telefon|e_?mail|ansprech|kontakt|adresse|person")

    def members(paths):
        for path in paths:
            try:
                root = etree.parse(str(path)).getroot()
            except etree.XMLSyntaxError:
                continue
            nodes = list(root.iter("{*}member")) + list(root.iter("{*}featureMember"))
            for i, m in enumerate(nodes):
                feat = next(iter(m), None)
                if feat is None:
                    continue
                vals = {}
                for c in feat:
                    k = local(c.tag)
                    if len(c) == 0 and not pd.search(k):
                        vals[k.lower()] = (c.text or "").strip()
                g = gml_geometry(feat)
                fid = feat.get("{http://www.opengis.net/gml/3.2}id") or feat.get("{http://www.opengis.net/gml}id") or f"{path.stem}-{i}"
                yield path.stem, fid, vals, (to4326(g) if g is not None else None)

    def fulda():
        for stem, fid, p, g in members(fams.get("lkfulda", [])):
            yield f"he-lkfulda-{fid}", g, dict(
                name=s(p, "plan_name", "bezeichnung") or None, municipality=s(p, "gmd") or None,
                plan_type="SO" if so_words.search(s(p, "plan_art")) else "BP",
                stichtag=_any_date(p.get("dat_recht")), link=_http(p.get("link_sonst")),
                source="Bebauungspläne Landkreis Fulda")
    group("Landkreis Fulda", fulda())

    def gdisued():
        for stem, fid, p, g in members(fams.get("gdisued", [])):
            typ = s(p, "typ", "art")
            if "flächennutzung" in typ.lower():
                continue
            # NAME_A is often a long internal id ("006-31-02-2975-004-…"): only
            # used when NAME is empty.
            yield f"he-gdisued-{stem.rsplit('_', 1)[0]}-{fid}", g, dict(
                name=s(p, "name") or s(p, "name_a") or None,
                municipality=s(p, "gemeinde") or None,
                plan_type="SO" if so_words.search(typ) else "BP",
                stichtag=_any_date(p.get("rechtskr")), link=_http(p.get("plan_ges") or p.get("planzeichn")),
                source="Kommunale Boden- und Raumplanung (GDI-Südhessen), dl-de/by-2.0")
    group("GDI-Südhessen", gdisued())

    def nh_vb_mabi(prefix, src):
        for stem, fid, p, g in members(fams.get(prefix, [])):
            title = s(p, "officialtitle", "planname", "name")
            nr = s(p, "nummerdesbebauungsplanes", "alternativetitle", "plannr", "plan_id", "regnum")
            if re.fullmatch(r"\d{6}_\d{4}_[^ ]+_\d{3}", title):  # code-only titles: 632003_2268_Nr10_000
                parts = title.split("_")
                title = " ".join(parts[2:-1]).replace("-", " ")
            if re.fullmatch(r"\d{6}_\d{4}_.*", nr):  # internal code, not a plan number
                nr = ""
            typ = s(p, "plantypename", "planart", "typ")
            muni = s(p, "gemeinde")
            yield f"he-{prefix}-{stem.rsplit('_', 1)[0]}-{fid}", g, dict(
                name=nm(nr if nr and nr not in title else "", title),
                municipality=muni or None, plan_type="SO" if so_words.search(typ) else "BP",
                status=s(p, "aktuellerrechtsstand", "rechtszustand", "status") or None,
                stichtag=_any_date(p.get("datum_rechtswirksamkeit") or p.get("datumrechtskraft") or p.get("validfrom") or p.get("rechtskr")),
                link=_http(p.get("url")), source=src)
    group("Nordhessen", nh_vb_mabi("nh", "Bebauungspläne Nordhessen (GDI Nordhessen / Nordosthessen)"))
    group("Vogelsberg", nh_vb_mabi("vb", "Bebauungspläne Vogelsbergkreis (Geoportal Vogelsberg)"))
    group("Marburg-Biedenkopf", nh_vb_mabi("mabi", "Bauleitplanung Landkreis Marburg-Biedenkopf"))


def run_he(out: Out) -> None:
    """Hessen: no statewide service — the municipal/Kreis/Regionalverband
    services (add_he, names + links) first, then Minonexus' compilation for
    the outlines those lack."""
    rich = add_he(out)
    n = add_mino(out, "he", skip=overlap_index(rich) if rich else None)
    print(f"  HE: {n} Minonexus duplicates of named plans dropped")


def run_sl(out: Out) -> None:
    """Saarland: the LVGL's per-Gemeinde INSPIRE PLU WFS (names), then Minonexus outlines for plans those services lack."""
    import glob

    src = ("Geplante Bodennutzung Bebauungspläne, LVGL Saarland / Gemeinden "
           "(Nutzung frei, Urheberrecht vorbehalten)")
    services = json.load(open("downloads/bplan_10/services.json", encoding="utf-8"))
    rich = []
    for sid, gemeinde in services.items():
        for el in iter_gml_features(f"downloads/bplan_10/{sid}_page_*.gml", {"SpatialPlan"}):
            geom = gml_geometry(el)
            if geom is None:
                out.skipped += 1
                continue
            geom = auto4326(geom)
            local_id = first_text(el, {"localId"})
            title = own_text(el, {"officialTitle"}) or first_text(el, {"officialTitle"}) \
                or local_id
            if title and title.startswith("BP_Plan_"):
                title = title[len("BP_Plan_"):].replace("_", " ")
            if out.add_plan(f"{sid}-{local_id or title}", geom, name=title,
                            municipality=gemeinde, plan_type="BP", level="boundary",
                            source=src):
                rich.append(geom)
    n = add_mino(out, "sl", skip=overlap_index(rich) if rich else None)
    print(f"  SL: {len(rich)} plans from LVGL services, {n} Minonexus duplicates dropped")


DIPLAN_STATE = {
    "fixed": "rechtskräftig", "planned": "geplant", "inPreparation": "in Aufstellung",
    "discontinued": "eingestellt", "completelyReversed": "aufgehoben",
}


def run_by(out: Out) -> None:
    """Bayern: DiPlanPortal (names, state, Geltungsbereich),
    then Minonexus outlines for plans the portal lacks (county RIWA layers
    etc.). Contact data was already dropped at download."""
    from shapely.geometry import shape

    src = "DiPlanPortal Bayern / Gemeinden"
    rich = []
    path = Path("downloads/bplan_09/diplan_details.ndjson")
    for line in path.open(encoding="utf-8"):
        rec = json.loads(line)
        if not rec.get("spatial"):
            out.skipped += 1
            continue
        try:
            geom = shape(rec["spatial"])
        except Exception:  # noqa: BLE001 — unreadable geometry: skip, never guess
            out.skipped += 1
            continue
        name = (rec.get("title") or "").strip() or (rec.get("description") or "").strip() or None
        muni = None
        if rec.get("maintainerNames"):
            muni = re.sub(r"\s*\(\d+\)\s*$", "", rec["maintainerNames"][0]).strip() or None
        docs = [d.get("url") for d in (rec.get("documents") or []) if isinstance(d, dict)]
        link = next((u for u in docs if u and u.lower().endswith(".pdf")), None) or \
            f"https://portal.diplanung.de/details/{rec['id']}"
        period = rec.get("procedurePeriod") or {}
        if out.add_plan(
            rec["id"], geom, name=name, municipality=muni,
            plan_type="FP" if rec.get("planType") == "landUsePlan" else "BP",
            status=DIPLAN_STATE.get(rec.get("planState") or "", rec.get("planState")),
            stichtag=(period.get("endDate") or "")[:10] or None,
            level="boundary", link=link, source=src,
        ):
            rich.append(geom)
    n_diplan = len(rich)
    n_riwa, n_riwa_dup = add_by_riwa(out, rich)
    n = add_mino(out, "by", skip=overlap_index(rich) if rich else None)
    print(f"  BY: {n_diplan} plans from DiPlanPortal, {n_riwa} from RIWA layers "
          f"({n_riwa_dup} duplicates skipped), {n} Minonexus duplicates dropped")


def add_by_riwa(out: Out, rich: list) -> tuple[int, int]:
    """Bavarian RIWA (vianovis) per-Kreis/Gemeinde layers. Landkreis layers
    first, then Gemeinde layers; each layer is checked against everything
    loaded before it (DiPlanPortal included). Records are kept only when
    gemeinde_id is a real Bavarian AGS (09 + 6 digits)."""
    from shapely.geometry import shape

    base = Path("downloads/bplan_09/riwa")
    if not base.exists():
        return 0, 0
    names = gemeinde_names()
    to4326 = transformer(25832)
    files = sorted(base.glob("*.json"), key=lambda p: (0 if "_lk__" in p.name else 1, p.name))
    added = dup = 0
    for path in files:
        skip = overlap_index(list(rich)) if rich else None
        for r in json.loads(path.read_text()):
            gid = str(r.get("gdesl") or "").strip()
            ags = "09" + gid if re.fullmatch(r"\d{6}", gid) else ""
            if not ags or ags not in names:
                continue
            try:
                g = shape(r["geometry"]) if r.get("geometry") else None
            except Exception:  # noqa: BLE001
                g = None
            if g is None or g.is_empty:
                out.skipped += 1
                continue
            g = to4326(g if g.is_valid else g.buffer(0))
            if skip and skip(g):
                dup += 1
                continue
            art = r.get("art") or ""
            files_ = r.get("files") or []
            doc = next((x["url"] for x in files_ if "Plan" in x["label"] or "Gesamt" in x["label"]), None) \
                or next((x["url"] for x in files_ if "Begründung" not in x["label"]), None)
            if out.add_plan(f"riwa-{path.stem}-{r.get('id')}", g,
                            name=(r.get("bezeichnung") or r.get("nr_gmd") or "").strip() or None,
                            municipality=(r.get("gemeinde") or "").strip() or names.get(ags),
                            plan_type="BP" if "BPlan" in art or "Bebauungsplan" in art else "SO",
                            status=re.sub(r"\s*\(.*\)\s*$", "", r.get("status") or "").strip() or None,
                            stichtag=_past_date(_de_iso(r.get("datum"))),
                            level="boundary", link=_clean_url((doc or "").strip()),
                            source="Bebauungspläne (RIWA GIS / vianovis), Landkreise und Gemeinden in Bayern"):
                rich.append(g)
                added += 1
    return added, dup


def _de_iso(v) -> str | None:
    m = re.fullmatch(r"(\d{2})\.(\d{2})\.(\d{4})", (v or "").strip())
    return f"{m[3]}-{m[2]}-{m[1]}" if m else None


READERS: dict[str, callable] = {
    "01": run_sh,
    "03": run_ni,
    "06": run_he,
    "09": run_by,
    "10": run_sl,
    "07": run_rp,
    "02": run_hh,
    "04": run_hb,
    "05": run_nrw,
    "08": run_bw,
    "11": run_be,
    "12": run_bb,
    "13": run_mv,
    "14": run_sn,
    "15": run_st,
    "16": run_th,
}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--land", required=True)
    ap.add_argument("--out", default="out")
    args = ap.parse_args()
    if args.land not in READERS:
        raise SystemExit(f"no reader for land {args.land}; have: {sorted(READERS)}")
    out = Out(args.land, Path(args.out))
    READERS[args.land](out)
    out.close()


if __name__ == "__main__":
    main()
