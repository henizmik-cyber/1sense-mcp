#!/usr/bin/env python3
"""Bodenrichtwerte (BRW) for the Länder beyond NRW — one reader per source,
all writing the same outputs as ingest_brw.py (NRW):

  out/sql-brw-<land>/brw_*.sql          -> ./load_d1.sh remote out/sql-brw-<land>  (main DB)
  out/r2/geo/brw/<land>/<zone_id>.json  -> upload_r2.py
  out/tiles/brw_<land>.ndjson           -> appended into the national BRW tileset

Sources (verified 2026-11-28; see the shared rollout notes):
  06 Hessen          WFS 2024 as zipped CSV pages      downloads/brw_he   dl-de/zero-2.0
  02 Hamburg         VBORIS CSV 2026                   downloads/brw_hh   dl-de/by-2.0
  15 Sachsen-Anhalt  VBORIS CSV 2026 (zip)             downloads/brw_st   dl-de/by-2.0
  11 Berlin          WFS GeoJSON 2026 (EPSG:25833)     downloads/brw_be   dl-de/zero-2.0
  12 Brandenburg     OGC API GeoJSON pages (WGS84)     downloads/brw_bb   dl-de/by-2.0
  16 Thüringen       WFS GML 3.2 2026                  downloads/brw_th   CC BY 4.0

Several sources carry more than one value per zone polygon (e.g. EFH/MFH in
Hamburg); each value becomes its own row with a suffixed zone_id.

Usage:  python3 ingest_brw_land.py --land 06
"""

from __future__ import annotations

import argparse
import csv
import glob
import io
import json
import re
import sys
import zipfile
from datetime import datetime
from pathlib import Path

from common import NdjsonWriter, SqlChunkWriter, round_coords, write_geojson
from derive_attributes import tie_rank

BRW_COLUMNS = [
    "zone_id", "brw_eur_m2", "stand", "nutzungsart", "entwicklungszustand",
    "municipality", "minx", "miny", "maxx", "maxy", "geometry_key", "land",
]

csv.field_size_limit(sys.maxsize)  # WKT polygons can be megabytes


def parse_number(value) -> float | None:
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return None if value != value else float(value)
    text = str(value).strip()
    if not text:
        return None
    if "," in text:
        text = text.replace(".", "").replace(",", ".")
    try:
        return float(text)
    except ValueError:
        return None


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


def short_code(label) -> str | None:
    """'Wohnbaufläche (W)' -> 'W'; plain codes pass through."""
    if label is None:
        return None
    text = str(label).strip()
    m = re.search(r"\(([A-Za-zÄÖÜäöü]+)\)\s*$", text)
    return m.group(1) if m else (text or None)


class Out:
    def __init__(self, land: str, out: Path):
        self.land = land
        self.out = out
        self.sql = SqlChunkWriter(out / f"sql-brw-{land}", "brw", "bodenrichtwerte",
                                  BRW_COLUMNS)
        self.tiles = NdjsonWriter(out / "tiles" / f"brw_{land}.ndjson")
        self.seen: dict[str, int] = {}
        self.geoms_written: set[str] = set()
        # The map shape of the outline being written: consecutive values on
        # the same outline (a stack) keep the best-ranked use, see
        # derive_attributes.tie_rank (building land before farmland before
        # forest) — the same choice the parcel attributes make.
        self.pending: tuple[str, float, dict, dict] | None = None
        self.count = 0
        self.skipped = 0

    def add(self, key: str, brw, stand, nutzung, entw, muni, geom_4326,
            zone_no: str | None = None) -> None:
        """One BRW value. Values that share one zone polygon (EFH/MFH/…)
        get one R2 geometry file and one map shape instead of one stacked
        copy each. They are grouped by the polygon itself — Hamburg gives
        every value its own WNUM, so zone numbers can't be trusted for it."""
        import hashlib

        zone_no = "g" + hashlib.sha1(geom_4326.wkb).hexdigest()[:16] \
            if geom_4326 is not None else zone_no
        brw = parse_number(brw)
        if brw is None or geom_4326 is None or geom_4326.is_empty:
            self.skipped += 1  # no parseable value or shape: never guess
            return
        base = re.sub(r"\W+", "-", f"{self.land}-{key}").strip("-")
        n = self.seen.get(base, 0) + 1
        self.seen[base] = n
        zone_id = base if n == 1 else f"{base}-{n}"
        geom_id = (re.sub(r"\W+", "-", f"{self.land}-{zone_no}").strip("-")
                   if zone_no else zone_id)
        minx, miny, maxx, maxy = geom_4326.bounds
        geom_key = f"geo/brw/{self.land}/{geom_id}.json"
        stand = iso_date(stand)
        nutzung = short_code(nutzung)
        entw = short_code(entw)
        self.sql.add([
            zone_id, round(brw, 2), stand, nutzung, entw,
            (str(muni) if muni else None),
            round(minx, 7), round(miny, 7), round(maxx, 7), round(maxy, 7),
            geom_key, self.land,
        ])
        if geom_key not in self.geoms_written:
            self.geoms_written.add(geom_key)
            geometry = round_coords(geom_4326.__geo_interface__, 6)
            write_geojson(self.out / "r2" / geom_key,
                          {"type": "Feature", "properties": {"zone_id": geom_id},
                           "geometry": geometry})
            # Map shows one value per outline; the panel/tool list all.
            self.flush_pending()
            self.pending = (geom_key, tie_rank(nutzung), {"zone_id": geom_id, "brw_eur_m2": round(brw, 2),
                            "nutzungsart": nutzung, "stand": stand}, geometry)
        elif self.pending and self.pending[0] == geom_key and tie_rank(nutzung) < self.pending[1]:
            self.pending = (geom_key, tie_rank(nutzung), {"zone_id": geom_id, "brw_eur_m2": round(brw, 2),
                            "nutzungsart": nutzung, "stand": stand}, self.pending[3])
        self.count += 1

    def flush_pending(self) -> None:
        if self.pending:
            self.tiles.add(self.pending[2], self.pending[3])
            self.pending = None

    def close(self) -> None:
        files = self.sql.close()
        self.flush_pending()
        self.tiles.close()
        print(f"Done ({self.land}): {self.count} BRW rows -> {files} SQL file(s)"
              + (f", {self.skipped} skipped (no value/geometry)" if self.skipped else ""))


def transformer(src_epsg: int):
    from pyproj import Transformer
    from shapely.ops import transform

    tf = Transformer.from_crs(src_epsg, 4326, always_xy=True)
    return lambda g: transform(tf.transform, g)


def strip_zone_prefix(geom):
    """Hamburg writes eastings as 32xxxxxxx (zone prefix): drop it."""
    from shapely.ops import transform

    def fix(x, y, z=None):
        import numpy as np

        x = np.asarray(x)
        x = np.where(x > 1e7, x - 32_000_000, x)
        return (x, y) if z is None else (x, y, z)

    return transform(fix, geom)


# ---------- readers ----------

def find_wkt(fields) -> str | None:
    """The polygon's column differs per publisher (last column in Hamburg,
    elsewhere in Sachsen-Anhalt, 'umring' sometimes empty in Hessen): take
    the field that actually holds a (MULTI)POLYGON."""
    for v in fields:
        if v and v.lstrip().upper().startswith(("POLYGON", "MULTIPOLYGON")):
            return v.strip()
    return None


def read_vboris_csv(text_stream, out: Out, to4326, prefix_fix=False) -> None:
    """VBORIS CSV (HH, ST): '|' separated, polygon as WKT in one of the fields."""
    from shapely import wkt

    reader = csv.reader(text_stream, delimiter="|", quoting=csv.QUOTE_NONE)
    header = [h.strip().lstrip("﻿") for h in next(reader)]
    idx = {h: i for i, h in enumerate(header)}
    for row in reader:
        wkt_text = find_wkt(row)
        if wkt_text is None or len(row) < len(header) - 1:
            out.skipped += 1
            continue
        geom = wkt.loads(wkt_text)
        if prefix_fix:
            geom = strip_zone_prefix(geom)
        g = lambda f: row[idx[f]] if f in idx else None  # noqa: E731
        key = f"{g('WNUM')}-{g('NUTA') or ''}{('-' + g('ERGNUTA')) if g('ERGNUTA') else ''}"
        out.add(key, g("BRW"), g("STAG"), g("NUTA"), g("ENTW"), g("GENA"), to4326(geom),
                zone_no=g("WNUM"))


def run_hh(out: Out) -> None:
    to4326 = transformer(25832)
    for z in sorted(glob.glob("downloads/brw_hh/*csv*.zip")):
        with zipfile.ZipFile(z) as zf:
            for n in zf.namelist():
                if n.lower().endswith(".csv"):
                    with zf.open(n) as fh:
                        read_vboris_csv(io.TextIOWrapper(fh, "utf-8-sig"), out, to4326,
                                        prefix_fix=True)


def run_st(out: Out) -> None:
    to4326 = transformer(25832)
    for z in sorted(glob.glob("downloads/brw_st/*.zip")):
        with zipfile.ZipFile(z) as zf:
            for n in zf.namelist():
                if re.search(r"br_15_.*\.csv$", n):
                    with zf.open(n) as fh:
                        read_vboris_csv(io.TextIOWrapper(fh, "utf-8-sig"), out, to4326)


def read_boris_csv_zips(out: Out, pattern: str, land_filter: str | None = None,
                        default_muni: str | None = None) -> None:
    """AdV BRM CSV as served by the BORIS WFS 'application/x-zip-csv' output
    (Hessen, Niedersachsen/Bremen): '|' separated, Latin-1, WKT in 'umring'
    (sometimes elsewhere). `land_filter` keeps rows whose Gemeindekennzeichen
    starts with that Land prefix — the LGLN service mixes NI and HB."""
    from shapely import wkt

    to4326 = transformer(25832)
    for z in sorted(glob.glob(pattern)):
        with zipfile.ZipFile(z) as zf:
            for n in zf.namelist():
                if not n.lower().endswith(".csv"):
                    continue
                with zf.open(n) as fh:
                    reader = csv.DictReader(io.TextIOWrapper(fh, "latin-1"),
                                            delimiter="|", quoting=csv.QUOTE_NONE)
                    for r in reader:
                        if land_filter and not str(r.get("gemeindekennzeichen") or "") \
                                .startswith(land_filter):
                            continue
                        extra = r.get(None) or []  # fields beyond the header
                        text = find_wkt(list(r.values())[:-1] + list(extra)
                                        if None in r else list(r.values()))
                        if not text:
                            out.skipped += 1
                            continue
                        key = f"{r.get('bodenrichtwertNummer')}-{r.get('nutzungArt') or ''}"
                        out.add(key, r.get("bodenrichtwert"), r.get("stichtag"),
                                r.get("nutzungArt"), r.get("entwicklungszustand"),
                                r.get("gemeindename") or default_muni,
                                to4326(wkt.loads(text)))


def read_boris_gml_records(out: Out, pattern: str, land_filter: str | None = None,
                           default_muni: str | None = None) -> None:
    """Single BR_BodenrichtwertZonal records saved as GML because the
    server's CSV export fails on them (one Niedersachsen record, 2026)."""
    from lxml import etree
    from shapely.geometry import Polygon

    to4326 = transformer(25832)
    for path in sorted(glob.glob(pattern)):
        root = etree.parse(path).getroot()
        for el in root.iter():
            if not str(el.tag).endswith("BR_BodenrichtwertZonal"):
                continue
            vals: dict[str, str] = {}
            rings = []
            for n in el.iter():
                ln = str(n.tag).rsplit("}", 1)[-1]
                if ln in ("bodenrichtwert", "stichtag", "bodenrichtwertNummer",
                          "entwicklungszustand", "art", "name", "land") and n.text \
                        and ln not in vals:
                    vals[ln] = n.text.strip()
                if ln == "posList" and n.text:
                    v = [float(x) for x in n.text.split()]
                    rings.append(list(zip(v[0::2], v[1::2])))
            if land_filter and vals.get("land") and vals["land"] != land_filter:
                continue
            if not rings:
                out.skipped += 1
                continue
            geom = Polygon(rings[0], rings[1:])
            out.add(f"{vals.get('bodenrichtwertNummer')}-{vals.get('art') or ''}",
                    vals.get("bodenrichtwert"), vals.get("stichtag"), vals.get("art"),
                    vals.get("entwicklungszustand"), vals.get("name") or default_muni,
                    to4326(geom))


HE_LABELS = {  # 2024 Nutzungsart code -> label in multi-value 2026 answers
    "A": "acker", "GR": "grünland", "F": "forstwirtschaftliche fläche",
    "LW": "landwirtschaftliche fläche", "W": "wohnbaufläche", "M": "gemischte baufläche",
    "G": "gewerbliche baufläche", "FGA": "freizeitgartenfläche", "KGA": "kleingartenfläche",
}


def he_value(text: str | None, nutzung: str | None) -> float | None:
    """'6800 EUR/m²' -> 6800; 'Acker: 0,90 EUR/m²;Grünland: 0,70 EUR/m²' ->
    the value for this row's Nutzungsart, or None when it is not listed."""
    if not text:
        return None
    if ":" not in text:
        return parse_number(text.split(" ")[0])
    want = HE_LABELS.get((nutzung or "").upper())
    for part in text.split(";"):
        label, _, val = part.partition(":")
        if want and label.strip().lower() == want:
            return parse_number(val.strip().split(" ")[0])
    return None


def run_he(out: Out) -> None:
    """BORIS-Hessen: zone polygons from the open 2024 WFS (zipped CSV pages);
    where harvest_he_brw2026.py found the same zone (number + extent) in the
    2026 service, its 2026 value replaces the 2024 one. Both dl-de/zero-2.0."""
    import hashlib

    from shapely import wkt

    cache = Path("out/he2026/gfi.jsonl")
    gfi = {}
    if cache.exists():
        for line in cache.open(encoding="utf-8"):
            r = json.loads(line)
            gfi[r["h"]] = r["f"]
    to4326 = transformer(25832)
    updated = kept = 0
    for z in sorted(glob.glob("downloads/brw_he/page_*.zip")):
        with zipfile.ZipFile(z) as zf:
            for n in zf.namelist():
                if not n.lower().endswith(".csv"):
                    continue
                with zf.open(n) as fh:
                    reader = csv.DictReader(io.TextIOWrapper(fh, "latin-1"), delimiter="|",
                                            quoting=csv.QUOTE_NONE)
                    for r in reader:
                        extra = r.get(None) or []
                        text = find_wkt(list(r.values())[:-1] + list(extra)
                                        if None in r else list(r.values()))
                        if not text:
                            out.skipped += 1
                            continue
                        geom = wkt.loads(text)
                        num = str(r.get("bodenrichtwertNummer") or "")
                        brw, stand, entw = r.get("bodenrichtwert"), r.get("stichtag"), \
                            r.get("entwicklungszustand")
                        h = hashlib.sha1(text.encode()).hexdigest()[:16]
                        x0, y0, x1, y1 = geom.bounds
                        for f in gfi.get(h, []):
                            b = f.get("bbox")
                            if f.get("WNUM") == num and b and max(
                                    abs(b[0] - x0), abs(b[1] - y0), abs(b[2] - x1), abs(b[3] - y1)) < 20:
                                v26 = he_value(f.get("BRW"), r.get("nutzungArt"))
                                if v26 is None:
                                    continue  # unreadable 2026 value: keep 2024
                                brw, stand = v26, f.get("STAG")
                                entw = code_for(f.get("ENTW_KLART"), ENTW_CODES) or entw
                                updated += 1
                                break
                        else:
                            kept += 1
                        key = f"{num}-{r.get('nutzungArt') or ''}"
                        out.add(key, brw, stand, r.get("nutzungArt"), entw,
                                r.get("gemeindename"), to4326(geom))
    print(f"Hessen: {updated} values updated to 2026, {kept} kept at 2024 "
          f"(zone not found unchanged in 2026)")


def run_ni(out: Out) -> None:
    """BORIS.NI 2026 (LGLN borishb_2026_wfs, which also serves Bremen)."""
    read_boris_csv_zips(out, "downloads/brw_nihb/*.zip", land_filter="03")
    read_boris_gml_records(out, "downloads/brw_nihb/rec_*.gml", land_filter="03")


def run_hb(out: Out) -> None:
    """Bremen + Bremerhaven from the same service; Bremen-city rows carry no
    Gemeinde name (Kennzeichen 04/0/00/000) — the Land is the city."""
    read_boris_csv_zips(out, "downloads/brw_nihb/*.zip", land_filter="04",
                        default_muni="Bremen")
    read_boris_gml_records(out, "downloads/brw_nihb/rec_*.gml", land_filter="04",
                           default_muni="Bremen")


def run_mv(out: Out) -> None:
    """BORIS.MV OGC API 2026 (12 collections, WGS84). No Gemeinde field:
    names come from BKG VG250 by centroid (same as INSPIRE parcels)."""
    from shapely.geometry import shape

    from ingest_land import AdminLookup

    admin = AdminLookup(Path("downloads/vg250/vg250_ebenen_0101/DE_VG250.gpkg"), "13")
    for path in sorted(glob.glob("downloads/brw_mv/items_*.json")):
        coll = Path(path).stem.split("_", 1)[1].rsplit("_", 1)[0]
        for i, f in enumerate(json.load(open(path, encoding="utf-8")).get("features", [])):
            p = f.get("properties") or {}
            geom = shape(f["geometry"]) if f.get("geometry") else None
            muni = None
            if geom is not None and not geom.is_empty:
                c = geom.representative_point()
                muni = admin.municipality(c.x, c.y)
            out.add(f"{coll}-{f.get('id', i)}", p.get("brwkon"), p.get("stag"),
                    p.get("anukuerzel"), p.get("ewzkuerzel"), muni or p.get("otn"), geom)


def run_be(out: Out) -> None:
    from shapely.geometry import shape

    to4326 = transformer(25833)
    data = json.load(open("downloads/brw_be/brw2026.json", encoding="utf-8"))
    for f in data["features"]:
        p = f["properties"]
        # nutzung is "W - Wohngebiet": keep the code before the dash.
        nutzung = (p.get("nutzung") or "").split(" - ")[0] or None
        out.add(f"{p.get('brwid')}-{nutzung or ''}", p.get("brw"), p.get("stichtag"),
                nutzung, None, p.get("bezirk") or "Berlin",
                to4326(shape(f["geometry"])))


def run_bb(out: Out) -> None:
    """OGC API Features pages (WGS84). Codes resolved via the API's own
    code lists (BR_Art_Nutzung, BR_Entwicklungszustand_Bodenrichtwert)."""
    from shapely.geometry import shape

    art = json.load(open("downloads/brw_bb/gid_BR_Art_Nutzung.json"))["entries"]
    entw = json.load(open("downloads/brw_bb/gid_BR_Entwicklungszustand_Bodenrichtwert.json"))["entries"]
    for path in sorted(glob.glob("downloads/brw_bb/page_*.json")):
        for f in json.load(open(path, encoding="utf-8"))["features"]:
            p = f["properties"]
            nutz = p.get("nutzung")
            if isinstance(nutz, str):
                try:
                    nutz = json.loads(nutz)
                except ValueError:
                    nutz = None
            nutz_code = (nutz or {}).get("art") if isinstance(nutz, dict) else None
            gem = p.get("gemeinde")
            if isinstance(gem, str):
                try:
                    gem = json.loads(gem)
                except ValueError:
                    gem = None
            muni = None
            if isinstance(gem, list) and gem:
                muni = (gem[0].get("properties") or {}).get("bezeichnung")
            out.add(f"{p.get('bodenrichtwertNummer')}-{nutz_code or ''}",
                    p.get("bodenrichtwert"), p.get("stichtag"),
                    art.get(str(nutz_code)) if nutz_code else None,
                    entw.get(str(p.get("entwicklungszustand"))),
                    muni, shape(f["geometry"]),
                    zone_no=p.get("bodenrichtwertNummer"))


def run_th(out: Out) -> None:
    """BORIS Thüringen WFS GML 3.2, flat feature type boris:bodenrichtwertzone."""
    import geopandas as gpd

    gdf = gpd.read_file("downloads/brw_th/brw2026.gml")
    if gdf.crs is None:
        gdf = gdf.set_crs(25832)
    gdf = gdf.to_crs(4326)
    cols = {c.upper(): c for c in gdf.columns}
    g = lambda r, k: r[cols[k]] if k in cols else None  # noqa: E731
    for _, r in gdf.iterrows():
        nutz = g(r, "NUTZUNG_ART") or g(r, "NUTZUNGSART")
        out.add(f"{g(r, 'BODENRICHTWERTNUMMER')}-{g(r, 'NUTZUNGSART') or ''}",
                g(r, "BODENRICHTWERT"), g(r, "STICHTAG"), nutz,
                g(r, "ENTWICKLUNGSZUSTAND"), g(r, "GEMEINDENAME"), r.geometry)


# VBORIS long labels -> the short codes the other sources use.
NUTA_CODES = {
    "wohnbaufläche": "W", "gemischte baufläche": "M", "gewerbliche baufläche": "G",
    "sonderbaufläche": "S", "gemeinbedarfsfläche": "GB", "ackerland": "A",
    "grünland": "GR", "forstwirtschaftliche fläche": "F", "landwirtschaftliche fläche": "LW",
    "sonstige fläche": "SF", "verkehrsfläche": "V", "grünfläche": "GF",
}
ENTW_CODES = {
    "baureifes land": "B", "rohbauland": "R", "bauerwartungsland": "E",
    "fläche der land- oder forstwirtschaft": "LF", "sonstige fläche": "SF",
}


def code_for(label, table: dict[str, str]):
    if label is None:
        return None
    text = str(label).strip()
    return table.get(text.lower(), short_code(text))


def run_sn(out: Out) -> None:
    """Sachsen has no open Land-wide dataset; three cities publish theirs
    (dl-de/by-2.0, verified 2026-11-29): Leipzig 2026 (WFS GeoJSON, WGS84),
    Chemnitz 2026 (ArcGIS FeatureServer GeoJSON, WGS84), Dresden 2024 (WFS
    GML, EPSG:25833; the newest Stichtag Dresden publishes)."""
    import geopandas as gpd
    from shapely.geometry import shape

    for f in json.load(open("downloads/brw_sn/leipzig_2026.json", encoding="utf-8"))["features"]:
        p = f["properties"]
        nuta = code_for(p.get("nuta"), NUTA_CODES)
        out.add(f"L-{p.get('wnum')}-{nuta or ''}", p.get("brw"), p.get("stag"), nuta,
                code_for(p.get("entw"), ENTW_CODES), "Leipzig", shape(f["geometry"]),
                zone_no=p.get("wnum"))
    for path in sorted(glob.glob("downloads/brw_sn/chemnitz_2026_*.json")):
        for f in json.load(open(path, encoding="utf-8"))["features"]:
            p = f["properties"]
            if not f.get("geometry"):
                out.skipped += 1
                continue
            nuta = (p.get("NUTZUNGSART") or "").strip() or None
            out.add(f"C-{p.get('ID')}-{nuta or ''}", p.get("BRW"), p.get("STICHTAG"), nuta,
                    None, "Chemnitz", shape(f["geometry"]))
    gdf = gpd.read_file("downloads/brw_sn/dresden_2024.gml")
    if gdf.crs is None:
        gdf = gdf.set_crs(25833)
    gdf = gdf.to_crs(4326)
    for _, r in gdf.iterrows():
        # Some zones carry a second value (wert_2 …) for an overlapping use.
        for sfx in ("", "_2"):
            wert = r.get(f"wert{sfx}")
            if wert is None or wert != wert:
                continue
            nuta = r.get(f"art1{sfx}") or None
            out.add(f"D-{r.get(f'nr{sfx}')}-{nuta or ''}{sfx}", wert, r.get("stand"), nuta,
                    None, "Dresden", r.geometry)


def run_rp(out: Out) -> None:
    """Rheinland-Pfalz 2026 from the open Basisdienst (harvest_rp_brw2026.py:
    vector-tile outlines + GetFeatureInfo attributes; dl-de/by-2.0,
    "©GeoBasis-DE / LVermGeoRP (2026), dl-de/by-2-0 [Daten bearbeitet]").
    Zones whose answer could not be tied to them unambiguously are left out.
    Without a harvest, falls back to the Trier city dataset."""
    import pickle

    zones_path, gfi_path = Path("out/rp2026/zones.pkl"), Path("out/rp2026/gfi.jsonl")
    if zones_path.exists() and gfi_path.exists():
        zones = pickle.loads(zones_path.read_bytes())
        dropped = 0
        for line in gfi_path.open(encoding="utf-8"):
            r = json.loads(line)
            info = r.get("info") or []
            geom = zones.get((r["layer"], r["fid"]))
            if geom is None or len(info) != 1 or not r.get("exclusive"):
                dropped += 1
                continue
            a = info[0]
            brw = (a.get("Bodenrichtwert") or "").replace("€/m²", "").strip()
            nuta = a.get("Nutzungsart") or None
            out.add(f"RP-{r['layer']}-{r['fid']}-{nuta or ''}", brw, a.get("Wertermittlungsstichtag"),
                    nuta, a.get("Entwicklungszustand") or None, a.get("Gemeinde"), geom,
                    zone_no=f"{r['layer']}-{r['fid']}")
        # Stacked zones (one outline, several Nutzungsarten): every answer at
        # the shared point is one zone of the stack. Kept only when the
        # answers match the stack size one to one.
        stacks_path, stacked, stack_dropped = Path("out/rp2026/gfi_stacks.jsonl"), 0, 0
        if stacks_path.exists():
            for line in stacks_path.open(encoding="utf-8"):
                r = json.loads(line)
                info, fids = r.get("info") or [], r["fids"]
                geom = zones.get((r["layer"], fids[0]))
                if geom is None or len(info) != len(fids):
                    stack_dropped += len(fids)
                    continue
                for k, a in enumerate(info):
                    brw = (a.get("Bodenrichtwert") or "").replace("€/m²", "").strip()
                    nuta = a.get("Nutzungsart") or None
                    out.add(f"RP-{r['layer']}-{fids[0]}-s{k}-{nuta or ''}", brw,
                            a.get("Wertermittlungsstichtag"), nuta, a.get("Entwicklungszustand") or None,
                            a.get("Gemeinde"), geom, zone_no=f"{r['layer']}-{fids[0]}-s{k}")
                    stacked += 1
        dropped -= stacked
        print(f"Rheinland-Pfalz: {stacked} stacked zones added; {stack_dropped} in stacks whose "
              f"answers did not match one to one, {dropped} zones left out in all")
        return
    import geopandas as gpd

    gdf = gpd.read_file("downloads/brw_rp/trier_2026.gml")
    if gdf.crs is None:
        gdf = gdf.set_crs(25832)
    gdf = gdf.to_crs(4326)
    for _, r in gdf.iterrows():
        nuta = r.get("NUTZUNG") or None
        out.add(f"T-{r.get('WERTZONE')}-{r.get('OBJZONE') or ''}-{nuta or ''}", r.get("BORIWERT"),
                r.get("STICHTAG"), nuta, r.get("ENTWZUST") or None,
                r.get("GEMEINDE") or "Trier", r.geometry, zone_no=r.get("WERTZONE"))


READERS = {"02": run_hh, "03": run_ni, "04": run_hb, "06": run_he, "07": run_rp, "11": run_be,
           "12": run_bb, "13": run_mv, "14": run_sn, "15": run_st, "16": run_th}


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--land", required=True, choices=sorted(READERS))
    ap.add_argument("--out", default="out")
    args = ap.parse_args()
    out = Out(args.land, Path(args.out))
    READERS[args.land](out)
    out.close()


if __name__ == "__main__":
    main()
