"""Actual use (ALKIS tatsächliche Nutzung, TN) per parcel.

The open "ALKIS vereinfacht" exports of NRW, Brandenburg, Baden-Württemberg
and Bremen carry a layer NutzungFlurstueck: the TN areas already cut at
parcel borders, each piece with its parcel key (flstkennz), Nutzungsart and
function text (bez). Summing piece areas per parcel gives its actual use —
no geometry intersection needed.

Per parcel (out/attrs/actual_NN.csv):
  au       dominant use (taxonomy code below), by area
  au_pct   its share of the parcel, %
  au2      second use if it covers >= 20 %, else empty
  park_m2  area used as car park (Platz/Parkplatz)

This is the actual use recorded in the cadastre — not zoning and not a
statement about what may be built.

  python derive_actual_use.py --land 05
"""
from __future__ import annotations

import argparse
import csv
import glob
import subprocess
from concurrent.futures import ThreadPoolExecutor
from collections import defaultdict
from pathlib import Path

from common import normalize_kennzeichen

HERE = Path(__file__).parent
DL = HERE / "downloads"
ATTRS = HERE / "out" / "attrs"

# Where each Land's simplified-ALKIS exports are (gpkg or zipped shapefiles).
SOURCES = {
    "05": ["extracted/*_gru_vereinf_*.gpkg"],
    "12": ["bb/alkis_shape_*.zip"],
    "08": ["bw/ALKIS-oE_*_shp.zip"],
    "04": ["hb/ALKIS_ADV_SHP_HB_2026_10.zip", "hb/ALKIS_ADV_SHP_BHV_2026_10.zip"],
}

# Taxonomy: (Nutzungsart, function) -> code. Function overrides first, then
# the Nutzungsart default. Keep in sync with ACTUAL_USES in src/tools/parcels.ts.
BY_FUNCTION = {
    ("Platz", "Parkplatz"): "parking",
    ("Industrie- und Gewerbefläche", "Handel und Dienstleistung"): "retail_services",
    ("Industrie- und Gewerbefläche", "Handel"): "retail_services",
    ("Industrie- und Gewerbefläche", "Dienstleistung"): "retail_services",
    ("Industrie- und Gewerbefläche", "Gebäude- und Freifläche Handel und Dienstleistung"): "retail_services",
    ("Industrie- und Gewerbefläche", "Industrie und Gewerbe"): "industrial",
    ("Industrie- und Gewerbefläche", "Gebäude- und Freifläche Industrie und Gewerbe"): "industrial",
    ("Industrie- und Gewerbefläche", "Produktion"): "industrial",
    ("Industrie- und Gewerbefläche", "Handwerk"): "industrial",
    ("Industrie- und Gewerbefläche", "Lagerfläche"): "storage",
    ("Industrie- und Gewerbefläche", "Lagerung"): "storage",
    ("Industrie- und Gewerbefläche", "Logistik und Transport"): "storage",
    ("Fläche gemischter Nutzung", "Gebäude- und Freifläche Land- und Forstwirtschaft"): "farmstead",
    ("Fläche gemischter Nutzung", "Landwirtschaftliche Betriebsfläche"): "farmstead",
    ("Fläche gemischter Nutzung", "Forstwirtschaftliche Betriebsfläche"): "farmstead",
    ("Landwirtschaft", "Ackerland"): "arable",
    ("Landwirtschaft", "Grünland"): "grassland",
    ("Sport-, Freizeit- und Erholungsfläche", "Garten"): "garden",
    ("Sport-, Freizeit- und Erholungsfläche", "Kleingarten"): "garden",
    ("Sport-, Freizeit- und Erholungsfläche", "Wochenend- und Ferienhausfläche"): "garden",
}
UTILITY_FUNCTIONS = {
    "Kraftwerk", "Umspannstation", "Versorgungsanlage", "Wasserwerk", "Kläranlage, Klärwerk",
    "Abfallbehandlungsanlage", "Entsorgung", "Deponie (oberirdisch)", "Deponie (untertägig)",
    "Heizwerk", "Gaswerk", "Funk- und Fernmeldeanlage", "Windkraftanlage", "Solarpark",
}
BY_NUTZART = {
    "Wohnbaufläche": "residential",
    "Fläche gemischter Nutzung": "mixed",
    "Industrie- und Gewerbefläche": "commercial",
    "Fläche besonderer funktionaler Prägung": "public",
    "Platz": "square",
    "Straßenverkehr": "road", "Weg": "road",
    "Bahnverkehr": "rail",
    "Flugverkehr": "airport",
    "Schiffsverkehr": "port", "Hafenbecken": "port",
    "Sport-, Freizeit- und Erholungsfläche": "leisure",
    "Friedhof": "cemetery",
    "Tagebau, Grube, Steinbruch": "extraction", "Halde": "extraction", "Bergbaubetrieb": "extraction",
    "Landwirtschaft": "agriculture",
    "Wald": "forest", "Gehölz": "forest",
    "Heide": "natural", "Moor": "natural", "Sumpf": "natural", "Unland/Vegetationslose Fläche": "natural",
    "Fließgewässer": "water", "Stehendes Gewässer": "water", "Meer": "water",
}


def norm(s: str) -> str:
    """Shapefile exports spell 'Wohnbaufläche' as 'Wohnbauflaeche' and vary case."""
    s = (s or "").strip().lower()
    for a, b in (("ä", "ae"), ("ö", "oe"), ("ü", "ue"), ("ß", "ss")):
        s = s.replace(a, b)
    return " ".join("".join(ch if ch.isalnum() else " " for ch in s).split())


_FN = {(norm(a), norm(b)): v for (a, b), v in BY_FUNCTION.items()}
_UT = {norm(x) for x in UTILITY_FUNCTIONS}
_NA = {norm(k): v for k, v in BY_NUTZART.items()}
_IG = norm("Industrie- und Gewerbefläche")
# NAS / AAA-Shape class names: AX_IndustrieUndGewerbeflaeche -> industrie und gewerbeflaeche
_AX = {k.replace(" ", ""): k for k in _NA}


def split_combined(text: str) -> tuple[str, str]:
    """Niedersachsen writes 'Sport-, Freizeit- und Erholungsfläche, Kleingarten' in one
    field: split after the longest prefix that is a known Nutzungsart."""
    parts = (text or "").split(", ")
    for i in range(len(parts), 0, -1):
        head = ", ".join(parts[:i])
        if norm(head) in _NA:
            return head, ", ".join(parts[i:])
    return text or "", ""


# NAS exports carry function codes, not text (funktion / vegetationsmerkmal).
# The codes that change the class; others fall back to the Nutzungsart.
NAS_CODES = {
    ("AX_Platz", 5310): "Parkplatz",
    ("AX_IndustrieUndGewerbeflaeche", 1400): "Handel und Dienstleistung",
    ("AX_IndustrieUndGewerbeflaeche", 1700): "Industrie und Gewerbe",
    ("AX_IndustrieUndGewerbeflaeche", 1710): "Produktion",
    ("AX_IndustrieUndGewerbeflaeche", 1720): "Handwerk",
    ("AX_IndustrieUndGewerbeflaeche", 1740): "Lagerfläche",
    **{("AX_IndustrieUndGewerbeflaeche", c): "Versorgungsanlage"
       for c in (2500, 2510, 2520, 2530, 2540, 2550, 2560, 2570, 2580, 2600, 2610, 2620, 2630, 2640)},
    ("AX_FlaecheGemischterNutzung", 2700): "Gebäude- und Freifläche Land- und Forstwirtschaft",
    ("AX_FlaecheGemischterNutzung", 6800): "Landwirtschaftliche Betriebsfläche",
    ("AX_FlaecheGemischterNutzung", 7600): "Forstwirtschaftliche Betriebsfläche",
    ("AX_SportFreizeitUndErholungsflaeche", 4310): "Wochenend- und Ferienhausfläche",
    ("AX_SportFreizeitUndErholungsflaeche", 4440): "Kleingarten",
    ("AX_SportFreizeitUndErholungsflaeche", 4460): "Garten",
    ("AX_Landwirtschaft", 1010): "Ackerland",
    ("AX_Landwirtschaft", 1020): "Grünland",
}


def classify(nutzart: str, bez: str) -> str:
    nutzart, bez = norm(nutzart), norm(bez)
    if nutzart.startswith("ax "):
        nutzart = _AX.get(nutzart[3:].replace(" ", ""), nutzart)
    if (nutzart, bez) in _FN:
        return _FN[(nutzart, bez)]
    if nutzart == _IG and (bez in _UT or "versorgung" in bez or "entsorgung" in bez):
        return "utility"
    return _NA.get(nutzart, "other")


def parcel_id(flstkennz: str) -> str | None:
    """ALKIS key -> our parcel id (same rule as the parcel ingest)."""
    return normalize_kennzeichen(flstkennz) if flstkennz else None


def pieces(path: str):
    """(flstkennz, nutzart, bez, area) for every TN piece in one export."""
    src = path if path.endswith(".gpkg") else f"/vsizip/{path}"
    layers = subprocess.run(["ogrinfo", "-ro", "-q", src], capture_output=True, text=True).stdout
    layer = next((ln.split(":", 1)[1].split("(")[0].strip() for ln in layers.splitlines()
                  if ln.split(":", 1)[-1].split("(")[0].strip().lower() == "nutzungflurstueck"), None)
    if not layer:
        return
    out = subprocess.run(
        ["ogr2ogr", "-f", "CSV", "/vsistdout/", src, "-dialect", "OGRSQL", "-sql",
         f'SELECT flstkennz, nutzart, bez, OGR_GEOM_AREA AS a FROM "{layer}"'],
        capture_output=True, text=True, check=False).stdout
    rows = csv.reader(out.splitlines())
    next(rows, None)
    for r in rows:
        if len(r) >= 4:
            try:
                yield r[0], r[1], r[2], float(r[3] or 0)
            except ValueError:
                continue


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--land", required=True)
    args = ap.parse_args()
    files = sorted(f for pat in SOURCES[args.land] for f in glob.glob(str(DL / pat)))
    use: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    with ThreadPoolExecutor(10) as ex:
        for n, rows in enumerate(ex.map(lambda f: list(pieces(f)), files), 1):
            for key, nutzart, bez, area in rows:
                pid = parcel_id(key)
                if pid and pid.startswith(args.land):
                    use[pid][classify(nutzart, bez)] += area
            if n % 25 == 0 or n == len(files):
                print(f"{args.land}: {n}/{len(files)} files, {len(use)} parcels", flush=True)
    ATTRS.mkdir(parents=True, exist_ok=True)
    out = ATTRS / f"actual_{args.land}.csv"
    with out.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["id", "au", "au_pct", "au2", "park_m2"])
        for pid, by in use.items():
            total = sum(by.values()) or 1.0
            ranked = sorted(by.items(), key=lambda kv: -kv[1])
            au, a1 = ranked[0]
            au2 = ranked[1][0] if len(ranked) > 1 and ranked[1][1] / total >= 0.2 else ""
            w.writerow([pid, au, round(100 * a1 / total), au2, round(by.get("parking", 0.0))])
    print(f"{args.land}: wrote {out} ({len(use)} parcels)", flush=True)


if __name__ == "__main__":
    main()
