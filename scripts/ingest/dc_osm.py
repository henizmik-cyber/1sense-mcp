"""OSM power grid for the siting layer: substations and high-voltage lines.

Data © OpenStreetMap contributors, ODbL 1.0. Everything derived here stays
in its own files, tileset and D1 table (parcel_grid) — kept apart from the
cadastral data so ODbL share-alike applies to that layer only.

  python dc_osm.py downloads/dc/osm/germany-latest.osm.pbf
    -> out/dc/substations.geojsonl  (point per substation: kv, kind, name, operator, osm)
    -> out/dc/lines.geojsonl        (power lines/cables >= 60 kV: kv, name, operator, t, dc, osm)
  python dc_osm.py <pbf> --lines-only   re-extracts only the lines
"""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

OUT = Path(__file__).parent / "out" / "dc"
SKIP_KINDS = {"traction", "minor_distribution"}  # railway / street-level


def max_kv(voltage: str | None) -> int | None:
    if not voltage:
        return None
    vals = [int(v) for v in re.findall(r"\d+", voltage) if v.isdigit()]
    vals = [v for v in vals if v >= 1000]
    return max(vals) // 1000 if vals else None


def ogr(pbf: str, layer: str, where: str, geom: str, dest: Path) -> None:
    sql = (f"SELECT osm_id, {'osm_way_id, ' if layer == 'multipolygons' else ''}name, "
           "hstore_get_value(other_tags,'voltage') AS voltage, "
           "hstore_get_value(other_tags,'substation') AS kind, "
           "hstore_get_value(other_tags,'operator') AS operator, "
           "hstore_get_value(other_tags,'power') AS power, "
           "hstore_get_value(other_tags,'frequency') AS frequency, "
           f"{geom} AS geometry FROM {layer} WHERE {where}")
    subprocess.run(["ogr2ogr", "-f", "GeoJSONSeq", str(dest), pbf, "-dialect", "SQLite",
                    "-sql", sql, "-oo", "INTERLEAVED_READING=NO"], check=True,
                   env={"OSM_MAX_TMPFILE_SIZE": "4000", "PATH": "/opt/homebrew/bin:/usr/bin:/bin",
                        # power=substation closed ways become polygons too
                        "OSM_CONFIG_FILE": str(Path(__file__).parent / "osmconf_power.ini")})


def main() -> None:
    pbf = sys.argv[1]
    lines_only = "--lines-only" in sys.argv  # re-extract lines, keep substations
    OUT.mkdir(parents=True, exist_ok=True)
    raw = {n: OUT / f"raw_{n}.geojsonl" for n in ("sub_poly", "sub_point", "lines")}
    if not lines_only:
        ogr(pbf, "multipolygons", "hstore_get_value(other_tags,'power')='substation'",
            "geometry", raw["sub_poly"])
        ogr(pbf, "points", "hstore_get_value(other_tags,'power')='substation'", "geometry",
            raw["sub_point"])
    ogr(pbf, "lines", "hstore_get_value(other_tags,'power') IN ('line','cable')", "geometry",
        raw["lines"])

    n_line = 0
    with (OUT / "lines.geojsonl").open("w", encoding="utf-8") as out:
        for line in raw["lines"].open(encoding="utf-8"):
            f = json.loads(line)
            p = f["properties"]
            kv = max_kv(p.get("voltage"))
            if kv is None or kv < 60:
                continue
            out.write(json.dumps({"type": "Feature", "properties": {
                "kv": kv, "name": p.get("name"), "operator": p.get("operator"),
                # t: OSM power=line (overhead) or power=cable (underground/
                # submarine); dc: frequency=0, i.e. a direct-current link.
                "t": p.get("power"), "dc": True if (p.get("frequency") or "").strip() == "0" else None,
                "osm": f"way/{p.get('osm_id')}"}, "geometry": f["geometry"]},
                ensure_ascii=False) + "\n")
            n_line += 1
    if lines_only:
        print(f"lines >= 60 kV: {n_line}")
        return
    # Substations without a voltage tag: infer it from the >= 60 kV lines that
    # END within 150 m (lines terminate at substations; lines merely passing by
    # do not count) -> kv_source = "lines"; tagged ones keep "tag".
    import numpy as np
    import shapely
    from pyproj import Transformer

    tf = Transformer.from_crs(4326, 3035, always_xy=True)
    lfeats = [json.loads(l) for l in (OUT / "lines.geojsonl").open(encoding="utf-8")]
    ends, ekv = [], []
    for f in lfeats:
        g = f["geometry"]
        parts = g["coordinates"] if g["type"] == "MultiLineString" else [g["coordinates"]]
        for part in parts:
            for c in (part[0], part[-1]):
                ends.append(tf.transform(c[0], c[1]))
                ekv.append(f["properties"]["kv"])
    lkv = np.array(ekv)
    ltree = shapely.STRtree(shapely.points(np.array(ends))) if ends else None
    n_sub = n_inf = 0
    with (OUT / "substations.geojsonl").open("w", encoding="utf-8") as out:
        for name in ("sub_poly", "sub_point"):
            for line in raw[name].open(encoding="utf-8"):
                f = json.loads(line)
                p = f["properties"]
                if (p.get("kind") or "") in SKIP_KINDS:
                    continue
                osm = f"way/{p['osm_way_id']}" if p.get("osm_way_id") else f"node/{p.get('osm_id')}"
                if name == "sub_poly" and not p.get("osm_way_id"):
                    osm = f"relation/{p.get('osm_id')}"
                kv, src = max_kv(p.get("voltage")), "tag"
                shape = shapely.from_geojson(json.dumps(f["geometry"]))
                point = shape if shape.geom_type == "Point" else shape.point_on_surface()
                if kv is None and ltree is not None:
                    # Outline + 75 m for mapped areas, 150 m around a node.
                    area = shapely.transform(shape, lambda c: np.column_stack(tf.transform(c[:, 0], c[:, 1])))
                    hits = ltree.query(area.buffer(75 if shape.geom_type != "Point" else 150))
                    if len(hits):
                        kv, src = int(lkv[hits].max()), "lines"
                        n_inf += 1
                out.write(json.dumps({"type": "Feature", "properties": {
                    "kv": kv, "kv_source": src if kv else None, "kind": p.get("kind"),
                    "name": p.get("name"), "operator": p.get("operator"), "osm": osm},
                    "geometry": json.loads(shapely.to_geojson(point))}, ensure_ascii=False) + "\n")
                n_sub += 1
    print(f"substations: {n_sub} ({n_inf} voltages inferred from lines), lines >= 60 kV: {n_line}")


if __name__ == "__main__":
    main()
