"""Bavaria's actual land use (ALKIS-Tatsächliche Nutzung) as its own tileset,
landuse_by_vN.pmtiles (layer "tn"), for the map's Nutzung layer in Bayern.

Source: Bayerische Vermessungsverwaltung – www.geodaten.bayern.de, CC BY 4.0
(product page "ALKIS-Tatsächliche Nutzung (TN)", Komplettdatensatz Bayern):
  curl -C - -o downloads/by_tn/Nutzung_kreis.gpkg \\
       https://geodaten.bayern.de/odd/m/3/daten/tn/Nutzung_kreis.gpkg

These are land-use areas, not parcels: one area can span many Flurstücke and
one Flurstück can hold several areas. Bavarian parcel data stays not open.

Kept per area: the Nutzungsart (n, index into NUTZART), its colour group (g)
and the descriptive "bez" (e.g. "Fußgängerzone"). The "name" attribute
(proper names of squares, lakes, ...) is dropped on purpose — some are named
after people, and the map never shows personal names. The object id is
dropped too.

  python build_by_landuse.py [--version N]
"""
from __future__ import annotations

import argparse
import json
import subprocess
from pathlib import Path

HERE = Path(__file__).parent
SRC = HERE / "downloads" / "by_tn" / "Nutzung_kreis.gpkg"
TILES = HERE / "out" / "tiles"
RAW = HERE / "out" / "by_tn" / "tn.geojsonl"

# Order matters: n is the index. Keep in sync with TN_NAMES in src/map-page.ts.
NUTZART = [
    "Wohnbaufläche", "Fläche gemischter Nutzung", "Industrie- und Gewerbefläche",
    "Fläche besonderer funktionaler Prägung", "Sport-, Freizeit- und Erholungsfläche",
    "Friedhof", "Halde", "Bergbaubetrieb", "Tagebau, Grube, Steinbruch",
    "Straßenverkehr", "Weg", "Platz", "Bahnverkehr", "Flugverkehr", "Schiffsverkehr",
    "Landwirtschaft", "Wald", "Gehölz", "Heide", "Moor", "Sumpf",
    "Unland/Vegetationslose Fläche", "Fließgewässer", "Hafenbecken", "Stehendes Gewässer",
]
# Colour groups: w Wohnen, m gemischt, g Gewerbe/Abbau, p besondere Prägung
# (öffentlich), e Erholung/Friedhof, v Verkehr, a Landwirtschaft, f Wald/Gehölz,
# n Heide/Moor/Sumpf/Unland, h Gewässer.
GROUP = {
    "Wohnbaufläche": "w", "Fläche gemischter Nutzung": "m",
    "Industrie- und Gewerbefläche": "g", "Halde": "g", "Bergbaubetrieb": "g",
    "Tagebau, Grube, Steinbruch": "g", "Fläche besonderer funktionaler Prägung": "p",
    "Sport-, Freizeit- und Erholungsfläche": "e", "Friedhof": "e",
    "Straßenverkehr": "v", "Weg": "v", "Platz": "v", "Bahnverkehr": "v",
    "Flugverkehr": "v", "Schiffsverkehr": "v", "Landwirtschaft": "a",
    "Wald": "f", "Gehölz": "f", "Heide": "n", "Moor": "n", "Sumpf": "n",
    "Unland/Vegetationslose Fläche": "n", "Fließgewässer": "h", "Hafenbecken": "h",
    "Stehendes Gewässer": "h",
}


def norm(s: str) -> str:
    return " ".join((s or "").replace("\n", " ").split())


def layer_names() -> list[str]:
    """One layer per Landkreis / kreisfreie Stadt ("1: Landkreis Altötting (Multi Polygon)")."""
    out = subprocess.run(["ogrinfo", "-q", "-ro", str(SRC)], capture_output=True, text=True,
                         check=True).stdout
    return [ln.split(":", 1)[1].rsplit("(", 1)[0].strip() for ln in out.strip().splitlines()]


def raw_files() -> list[Path]:
    """Each Kreis layer reprojected to its own GeoJSONSeq (resumable)."""
    paths = []
    for i, layer in enumerate(layer_names()):
        path = RAW.parent / f"raw_{i:03d}.geojsonl"
        if not path.exists():
            part = path.with_suffix(".part")
            subprocess.run(["ogr2ogr", "-f", "GeoJSONSeq", "-t_srs", "EPSG:4326",
                            "-lco", "COORDINATE_PRECISION=6", "-select", "nutzart,bez",
                            str(part), str(SRC), layer], check=True)
            part.rename(path)
        paths.append(path)
    return paths


def lines(paths: list[Path]):
    for path in paths:
        with path.open(encoding="utf-8") as fh:
            yield from fh


def extract() -> None:
    RAW.parent.mkdir(parents=True, exist_ok=True)
    paths = raw_files()
    print(f"{len(paths)} Kreis layers extracted", flush=True)
    index = {n: i for i, n in enumerate(NUTZART)}
    unknown: dict[str, int] = {}
    kept = 0
    with RAW.open("w", encoding="utf-8") as out:
        for line in lines(paths):
            f = json.loads(line)
            if not f.get("geometry"):
                continue
            p = f.get("properties") or {}
            art = norm(p.get("nutzart"))
            if art not in index:
                unknown[art] = unknown.get(art, 0) + 1
                continue
            props = {"n": index[art], "g": GROUP[art]}
            bez = norm(p.get("bez"))
            if bez and bez != art:
                props["b"] = bez
            out.write(json.dumps({"type": "Feature", "properties": props, "geometry": f["geometry"]},
                                 ensure_ascii=False) + "\n")
            kept += 1
    print(f"{kept} land-use areas; unknown Nutzungsart: {unknown or 'none'}", flush=True)


def tiles(version: int) -> Path:
    out = TILES / f"landuse_by_v{version}.pmtiles"
    (TILES / "tmp").mkdir(parents=True, exist_ok=True)
    # Roads and paths (~half of all areas) only from z13, where they are
    # visible at all; below that the smallest areas are merged or dropped.
    feature_filter = json.dumps({"tn": ["any", [">=", "$zoom", 13], ["!=", "g", "v"]]})
    subprocess.run(["tippecanoe", "-o", str(out), "-l", "tn", "-Z", "10", "-z", "15", "-q", "--force",
                    "--read-parallel", "--detect-shared-borders", "-j", feature_filter,
                    "--coalesce-smallest-as-needed", "--drop-smallest-as-needed",
                    "--maximum-tile-bytes=1000000", "--simplification=2",
                    "--temporary-directory", str(TILES / "tmp"), str(RAW)],
                   check=True)
    print(f"built {out} ({out.stat().st_size / 1e6:.0f} MB)", flush=True)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--version", type=int, default=1)
    ap.add_argument("--skip-extract", action="store_true")
    args = ap.parse_args()
    if not args.skip_extract:
        extract()
    tiles(args.version)


if __name__ == "__main__":
    main()
