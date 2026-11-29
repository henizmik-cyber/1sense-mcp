"""Postcode areas for the map search and radius searches (places rows with
kind = 'plz'):

  shape / centre / bbox  OpenStreetMap boundary=postal_code areas from the
                         Germany extract (© OpenStreetMap contributors, ODbL)
                         -> downloads/plz/osm_postal_codes.geojsonl
  names                  the VG250 Gemeinden the area covers (>= 15 % of it,
                         at most two): "50226" -> "Frechen, Köln". GeoNames
                         place names are NOT used as labels: for business
                         postcodes they list the recipients (companies,
                         offices), which are no place names.
  fallback               PLZ without an OSM area (PO-box / bulk-recipient
                         codes): the GeoNames point (CC BY 4.0) with a ~2 km
                         box, labelled "<Gemeinde> (Postfach/Großkunde)"

The OSM extract (run from scripts/ingest):
  OSM_CONFIG_FILE=$PWD/osmconf_power.ini ogr2ogr -f GeoJSONSeq \\
    downloads/plz/osm_postal_codes.geojsonl downloads/dc/osm/germany-latest.osm.pbf \\
    -dialect SQLite -sql "SELECT osm_id, hstore_get_value(other_tags,'postal_code') AS plz,
      hstore_get_value(other_tags,'note') AS note, name, geometry FROM multipolygons
      WHERE boundary='postal_code'"

  python build_plz.py  ->  out/sql-plz/*.sql (DELETE kind='plz' + INSERTs)
"""
from __future__ import annotations

import csv
import json
import re
from collections import defaultdict
from pathlib import Path

import shapely

from build_places import VG250, ogr_features

HERE = Path(__file__).parent
OSM = HERE / "downloads" / "plz" / "osm_postal_codes.geojsonl"
GEONAMES = HERE / "downloads" / "plz" / "geonames" / "DE.txt"
SQL = HERE / "out" / "sql-plz"
ROWS_PER_STATEMENT = 200
STATE_CODE = {"Schleswig-Holstein": "01", "Hamburg": "02", "Niedersachsen": "03", "Bremen": "04",
              "Nordrhein-Westfalen": "05", "Hessen": "06", "Rheinland-Pfalz": "07",
              "Baden-Württemberg": "08", "Bayern": "09", "Saarland": "10", "Berlin": "11",
              "Brandenburg": "12", "Mecklenburg-Vorpommern": "13", "Sachsen": "14",
              "Sachsen-Anhalt": "15", "Thüringen": "16"}


def geonames():
    names, points, lands = defaultdict(list), {}, {}
    with GEONAMES.open(encoding="utf-8") as fh:
        for row in csv.reader(fh, delimiter="\t"):
            plz, place, state = row[1], row[2], row[3]
            if place not in names[plz]:
                names[plz].append(place)
            points.setdefault(plz, (float(row[10]), float(row[9])))
            lands.setdefault(plz, STATE_CODE.get(state, ""))
    return names, points, lands


class Gemeinden:
    """VG250 Gemeinde polygons (land areas) for labelling postcodes."""

    def __init__(self) -> None:
        self.names, geoms = [], []
        for f in ogr_features("vg250_gem"):
            self.names.append(f["properties"]["GEN"])
            geoms.append(shapely.from_geojson(json.dumps(f["geometry"])))
        self.geoms = geoms
        self.tree = shapely.STRtree(geoms)

    def covering(self, area) -> list[str]:
        total = shapely.area(area) or 1.0
        shares: dict[str, float] = {}
        for i in self.tree.query(area, predicate="intersects"):
            a = shapely.area(shapely.intersection(area, self.geoms[i])) / total
            shares[self.names[i]] = shares.get(self.names[i], 0.0) + a
        ranked = sorted(shares.items(), key=lambda kv: -kv[1])
        keep = [n for n, a in ranked if a >= 0.15][:2]
        return keep or [n for n, _ in ranked[:1]]

    def at(self, x: float, y: float) -> str | None:
        pt = shapely.Point(x, y)
        hits = self.tree.query(pt, predicate="within")
        return self.names[hits[0]] if len(hits) else None


def q(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def main() -> None:
    gn_names, gn_points, gn_lands = geonames()
    gem = Gemeinden()
    geoms, notes = defaultdict(list), {}
    for line in OSM.open(encoding="utf-8"):
        f = json.loads(line)
        p = f["properties"]
        plz = (p.get("plz") or "").strip()
        if re.fullmatch(r"\d{5}", plz) and f.get("geometry"):
            geoms[plz].append(shapely.from_geojson(json.dumps(f["geometry"])))
            if p.get("note"):
                notes.setdefault(plz, p["note"])
    rows = []
    for plz in sorted(set(geoms) | set(gn_points)):
        if plz in geoms:
            area = shapely.make_valid(shapely.union_all(geoms[plz]))
            c = shapely.centroid(area)
            if not shapely.contains(area, c):
                c = shapely.point_on_surface(area)
            bbox, cx, cy, src = shapely.bounds(area), c.x, c.y, "osm"
            name = ", ".join(gem.covering(area))
        else:
            cx, cy = gn_points[plz]
            bbox, src = (cx - 0.015, cy - 0.01, cx + 0.015, cy + 0.01), "geonames"
            town = gem.at(cx, cy)
            name = f"{town} (Postfach/Großkunde)" if town else "Postfach/Großkunde"
        rows.append((plz, gn_lands.get(plz, ""), name, [round(v, 5) for v in bbox],
                     round(cx, 5), round(cy, 5), src))
    values = [f"('plz', {q(land)}, {q(plz)}, {q(plz)}, {q(name)}, {q(plz)}, "
              f"{bb[0]}, {bb[1]}, {bb[2]}, {bb[3]}, {cx}, {cy})"
              for plz, land, name, bb, cx, cy, _ in rows]
    SQL.mkdir(parents=True, exist_ok=True)
    for old in SQL.glob("*.sql"):
        old.unlink()
    head = ("INSERT OR REPLACE INTO places (kind, land, code, name, context, search_key, "
            "minx, miny, maxx, maxy, cx, cy) VALUES\n")
    stmts = ["DELETE FROM places WHERE kind = 'plz';\n"] + [
        head + ",\n".join(values[i : i + ROWS_PER_STATEMENT]) + ";\n"
        for i in range(0, len(values), ROWS_PER_STATEMENT)]
    for n, i in enumerate(range(0, len(stmts), 25), 1):
        (SQL / f"plz_{n:04d}.sql").write_text("".join(stmts[i : i + 25]), encoding="utf-8")
    osm_n = sum(1 for r in rows if r[6] == "osm")
    print(f"{len(rows)} postcodes: {osm_n} with an OSM area, {len(rows) - osm_n} GeoNames points only")
    for r in rows:
        if r[0] in ("51063", "41513", "41515", "10115", "80331", "50226"):
            print(" ", r[0], r[2], r[4:6], r[6])


if __name__ == "__main__":
    main()
