"""Builds the two siting tilesets (separate from the parcel tiles):

  out/tiles/grid_v2.pmtiles    layers substations, lines (v2: lines carry t, dc)
                               — OpenStreetMap, ODbL; nothing else mixed in
  out/tiles/siting_v1.pmtiles  layers prot, n2k, lsg, wsg, flood, generation
                               — BfN (GeoNutzV), BfG (CC BY 4.0), MaStR (dl-de/by-2.0)
  out/tiles/generation_v2.pmtiles  layer gen: MaStR units >= 1 MW for the map's
                               Erzeugung layer (c class, mw, carrier, loc); big
                               units from z5, >= 10 MW from z8, all from z10

  python dc_tiles.py [grid|siting|generation ...]
"""
from __future__ import annotations

import glob
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).parent
DC = HERE / "out" / "dc"
TILES = HERE / "out" / "tiles"
DL = HERE / "downloads" / "dc"


def write_layer(name: str, features) -> Path:
    path = DC / f"layer_{name}.geojsonl"
    with path.open("w", encoding="utf-8") as out:
        for props, geom in features:
            out.write(json.dumps({"type": "Feature", "properties": props, "geometry": geom},
                                 ensure_ascii=False) + "\n")
    return path


def bfn(types: list[str], kind: str, keep=None):
    for t in types:
        for path in sorted(glob.glob(str(DL / "bfn" / f"{t}_*.geojson"))):
            for f in json.load(open(path, encoding="utf-8")).get("features", []):
                p = f.get("properties") or {}
                if f.get("geometry") and (keep is None or keep(p)):
                    yield {"name": p.get("NAME"), "kind": kind}, f["geometry"]


def gdb(zip_name: str, layer: str, kind: str):
    out = DC / f"raw_{kind}.geojsonl"
    select = ["-select", "NAME"] if kind == "wsg" else ["-select", "ESTFL_AREA"]
    subprocess.run(["ogr2ogr", "-f", "GeoJSONSeq", "-t_srs", "EPSG:4326", *select,
                    str(out), f"/vsizip/{DL / 'bfg' / zip_name}", layer], check=True)
    for line in out.open(encoding="utf-8"):
        f = json.loads(line)
        if f.get("geometry"):
            p = f.get("properties") or {}
            yield {"name": p.get("NAME") or p.get("ESTFL_AREA"), "kind": kind}, f["geometry"]


def tippecanoe(out: str, layers: dict[str, Path], minzoom: int, extra: list[str]) -> None:
    cmd = ["tippecanoe", "-o", str(TILES / out), "-Z", str(minzoom), "-z", "14", "-q", "--force",
           "--read-parallel", "--drop-densest-as-needed", "--temporary-directory", str(TILES / "tmp")]
    for name, path in layers.items():
        cmd += ["-L", f"{name}:{path}"]
    subprocess.run(cmd + extra, check=True)
    print(f"built {out}", flush=True)


def build_grid() -> None:
    tippecanoe("grid_v2.pmtiles", {"substations": DC / "substations.geojsonl",
                                   "lines": DC / "lines.geojsonl"}, 5, ["-r1"])


# Map colour class per MaStR Energieträger (keep in sync with GEN_CLASSES in
# src/map-page.ts): w wind, s solar, f fossil, b biomass/waste, h hydro, o other.
GEN_CLASS = {
    "Wind": "w", "Solare Strahlungsenergie": "s",
    "Braunkohle": "f", "Steinkohle": "f", "Erdgas": "f", "Mineralölprodukte": "f",
    "andere Gase": "f", "Grubengas": "f",
    "Biomasse": "b", "Klärschlamm": "b", "nicht biogener Abfall": "b",
    "Wasser": "h",
}


def build_generation() -> None:
    path = DC / "layer_gen.geojsonl"
    with (DC / "generation.geojsonl").open(encoding="utf-8") as src, path.open("w", encoding="utf-8") as out:
        for i, line in enumerate(src):
            f = json.loads(line)
            p = f["properties"]
            mw = float(p.get("mw") or 0)
            # i: plain row number, only to tell units at one point apart.
            f["properties"] = {"i": i, "c": GEN_CLASS.get(p.get("carrier"), "o"), "mw": round(mw, 2),
                               "carrier": p.get("carrier"), "loc": p.get("loc")}
            f["tippecanoe"] = {"minzoom": 5 if mw >= 50 else 8 if mw >= 10 else 10}
            out.write(json.dumps(f, ensure_ascii=False) + "\n")
    subprocess.run(["tippecanoe", "-o", str(TILES / "generation_v2.pmtiles"), "-l", "gen", "-Z5", "-z12",
                    "-r1", "-q", "--force", str(path)], check=True)
    print("built generation_v2.pmtiles", flush=True)


def build_siting() -> None:
    strict = lambda p: str(p.get("ZONIERUNG") or "").startswith(("Kernzone", "Pflegezone"))  # noqa: E731
    layers = {
        "prot": write_layer("prot", list(bfn(["Naturschutzgebiete", "Nationalparke",
                                              "Nationale_Naturmonumente"], "nsg"))
                            + list(bfn(["Biosphaerenreservate_Zonierung"], "br", strict))),
        "n2k": write_layer("n2k", bfn(["Fauna_Flora_Habitat_Gebiete", "Vogelschutzgebiete"], "n2k")),
        "lsg": write_layer("lsg", bfn(["Landschaftsschutzgebiete"], "lsg")),
        "wsg": write_layer("wsg", gdb("wsg_de.gdb.zip", "AM_drinkingWaterProtectionArea_DE", "wsg")),
        "flood": write_layer("flood", gdb("uesg_de.gdb.zip", "AM_floodplain_DE", "flood")),
    }
    if (DC / "generation.geojsonl").exists():
        layers["generation"] = DC / "generation.geojsonl"
    tippecanoe("siting_v1.pmtiles", layers, 6, ["--coalesce-densest-as-needed",
                                                "--simplify-only-low-zooms"])


if __name__ == "__main__":
    what = sys.argv[1:] or ["grid", "siting"]
    if "grid" in what:
        build_grid()
    if "siting" in what:
        build_siting()
    if "generation" in what:
        build_generation()
