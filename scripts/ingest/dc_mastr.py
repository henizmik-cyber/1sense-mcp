"""Generation units from the Marktstammdatenregister (Bundesnetzagentur,
dl-de/by-2.0: "Datenquelle: Marktstammdatenregister, © Bundesnetzagentur")
for the siting layer: units of >= 1 MW gross capacity, in operation, with
published coordinates (the register withholds them for small units).

No unit names are kept: units may be registered under private persons.

The register publishes no coordinates for most large combustion units
(about 70 GW, e.g. the Neurath lignite blocks). Those units are placed at an
matching OSM power=plant polygon in their municipality or, where the register
gives only the Kreis, their Kreis (loc="osm_plant"), else at the centre of that
area (VG250, © GeoBasis-DE / BKG, dl-de/by-2-0; loc="gemeinde" / "kreis");
units with coordinates have loc="unit". Good enough for area totals, not for
pinpointing a plant.

  python dc_mastr.py downloads/dc/mastr/Gesamtdatenexport.zip
    -> out/dc/generation.geojsonl  {group: wind|solar|other, mw, carrier, loc}
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

from lxml import etree

HERE = Path(__file__).parent
OUT = HERE / "out" / "dc" / "generation.geojsonl"
VG250 = HERE / "downloads" / "vg250" / "vg250_ebenen_0101" / "DE_VG250.gpkg"
MIN_KW = 1000.0
UNIT_FILES = re.compile(
    r"^Einheiten(Wind|Solar|Biomasse|Wasser|Verbrennung|Kernkraft|GeothermieGrubengasDruckentspannung)"
    r"(_\d+)?\.xml$")
GROUP = {"Wind": "wind", "Solar": "solar"}


def catalog(zf: zipfile.ZipFile) -> dict[str, str]:
    name = next(n for n in zf.namelist() if n.lower().startswith("katalogwerte"))
    vals = {}
    with zf.open(name) as fh:
        for _, el in etree.iterparse(fh, tag="Katalogwert"):
            vals[el.findtext("Id")] = el.findtext("Wert")
            el.clear()
    return vals


PLANTS = HERE / "out" / "dc" / "raw_plants.geojsonl"
# MaStR Energieträger -> OSM plant:source values that may host the unit
SOURCE_MATCH = {
    "Braunkohle": {"lignite", "coal"}, "Steinkohle": {"coal"}, "Erdgas": {"gas"},
    "andere Gase": {"gas"}, "Grubengas": {"gas"}, "Mineralölprodukte": {"oil", "diesel", "gas"},
    "nicht biogener Abfall": {"waste"}, "Klärschlamm": {"waste", "biomass", "biogas"},
    "Biomasse": {"biomass", "biogas"}, "Wärme": {"gas", "coal", "oil", "waste"},
}


class Locator:
    """Places units without coordinates by the area key the register gives
    (8-digit Gemeinde or, for many large units, only the 5-digit Kreis): the
    largest OSM power=plant polygon in that area with a matching fuel
    (loc="osm_plant"), else the area's centroid, or a point on its surface if
    the centroid falls outside (loc="gemeinde" / "kreis")."""

    def __init__(self) -> None:
        import shapely
        self.shapely = shapely
        # Keys: 8-digit Gemeinde (vg250_gem) and 5-digit Kreis (vg250_krs); the
        # register gives only the Kreis for many large units.
        self.gem: dict[str, object] = {}
        for layer in ("vg250_gem", "vg250_krs"):
            res = subprocess.run(
                ["ogr2ogr", "-f", "GeoJSONSeq", "/vsistdout/", str(VG250), "-t_srs", "EPSG:4326",
                 "-where", "GF = 4", "-select", "AGS", layer],
                check=True, capture_output=True, text=True)
            for line in res.stdout.splitlines():
                f = json.loads(line)
                ags = f["properties"]["AGS"]
                g = shapely.from_geojson(json.dumps(f["geometry"]))
                self.gem[ags] = shapely.union(self.gem[ags], g) if ags in self.gem else g
        self.plants, self.sources = [], []
        if PLANTS.exists():
            for line in PLANTS.open(encoding="utf-8"):
                f = json.loads(line)
                if f.get("geometry"):
                    self.plants.append(shapely.from_geojson(json.dumps(f["geometry"])))
                    src = (f["properties"].get("source") or "").lower()
                    self.sources.append({s.strip() for s in src.split(";") if s.strip()})
        self.tree = shapely.STRtree(self.plants) if self.plants else None

    def locate(self, ags: str, carrier: str | None):
        area = self.gem.get(ags)
        if area is None:
            return None
        want = SOURCE_MATCH.get(carrier or "", set())
        if self.tree is not None and want:
            hits = [i for i in self.tree.query(area, predicate="intersects")
                    if self.sources[i] & want]
            if hits:
                best = max(hits, key=lambda i: self.shapely.area(self.plants[i]))
                p = self.shapely.point_on_surface(self.plants[best])
                return "osm_plant", p.x, p.y
        c = self.shapely.centroid(area)
        if not self.shapely.contains(area, c):
            c = self.shapely.point_on_surface(area)
        return ("gemeinde" if len(ags) == 8 else "kreis"), c.x, c.y


def main() -> None:
    zf = zipfile.ZipFile(sys.argv[1])
    cat = catalog(zf)
    in_operation = {k for k, v in cat.items() if (v or "").strip() == "In Betrieb"}
    loc8 = Locator()
    print(f"{len(loc8.gem)} municipalities, {len(loc8.plants)} OSM plants", flush=True)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    n = 0
    placed = {"osm_plant": 0, "gemeinde": 0, "kreis": 0}
    with OUT.open("w", encoding="utf-8") as out:
        for name in sorted(zf.namelist()):
            m = UNIT_FILES.match(name)
            if not m:
                continue
            group = GROUP.get(m.group(1), "other")
            unit_tag = None
            with zf.open(name) as fh:
                for _, el in etree.iterparse(fh, events=("end",)):
                    if el.getparent() is None or el.getparent().getparent() is not None:
                        continue  # only direct children of the root are units
                    unit_tag = unit_tag or el.tag
                    try:
                        kw = float(el.findtext("Bruttoleistung") or 0)
                        lon, lat = el.findtext("Laengengrad"), el.findtext("Breitengrad")
                        status = el.findtext("EinheitBetriebsstatus")
                        if kw >= MIN_KW and status in in_operation:
                            carrier = cat.get(el.findtext("Energietraeger") or "")
                            loc, x, y = "unit", None, None
                            if lon and lat:
                                x, y = float(lon), float(lat)
                                if x > y:  # documentation hints at swapped axes in places
                                    x, y = y, x
                            else:
                                hit = loc8.locate(el.findtext("Gemeindeschluessel") or "", carrier)
                                if hit:
                                    loc, x, y = hit
                            if x is not None and 5 < x < 16 and 47 < y < 56:
                                out.write(json.dumps({"type": "Feature", "properties": {
                                    "group": group, "mw": round(kw / 1000, 2),
                                    "carrier": carrier, "loc": loc},
                                    "geometry": {"type": "Point", "coordinates": [x, y]}},
                                    ensure_ascii=False) + "\n")
                                n += 1
                                if loc in placed:
                                    placed[loc] += 1
                    except ValueError:
                        pass
                    el.clear()
            print(f"{name}: {n} units so far", flush=True)
    print(f"done: {n} units >= 1 MW in operation; without coordinates, placed at an OSM "
          f"plant: {placed['osm_plant']}, at the municipality: {placed['gemeinde']}, "
          f"at the Kreis: {placed['kreis']}")


if __name__ == "__main__":
    main()
