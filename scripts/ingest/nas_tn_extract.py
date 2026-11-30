"""Extract the TN (tatsächliche Nutzung) layers from ALKIS NAS XML files into
one small GeoPackage per input file, curves linearised, for
derive_actual_use_overlay.py (Hamburg, Sachsen).

  python nas_tn_extract.py --out out/tn/14 /vsizip/downloads/sn_nas/E_AMGR000001875165.zip/E_AMGR000001875165_0001.xml ...
  python nas_tn_extract.py --out out/tn/02 --zip downloads/hh/ALKIS_...zip      # all members, in parallel
"""
from __future__ import annotations

import argparse
import subprocess
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pyogrio

TN_CLASSES = {
    "AX_Wohnbauflaeche", "AX_IndustrieUndGewerbeflaeche", "AX_Halde", "AX_Bergbaubetrieb",
    "AX_TagebauGrubeSteinbruch", "AX_FlaecheGemischterNutzung", "AX_FlaecheBesondererFunktionalerPraegung",
    "AX_SportFreizeitUndErholungsflaeche", "AX_Friedhof", "AX_Strassenverkehr", "AX_Weg", "AX_Platz",
    "AX_Bahnverkehr", "AX_Flugverkehr", "AX_Schiffsverkehr", "AX_Landwirtschaft", "AX_Wald", "AX_Gehoelz",
    "AX_Heide", "AX_Moor", "AX_Sumpf", "AX_UnlandVegetationsloseFlaeche", "AX_Fliessgewaesser",
    "AX_Hafenbecken", "AX_StehendesGewaesser", "AX_Meer",
}


def extract(src: str, out_dir: Path) -> str:
    dst = out_dir / (Path(src).stem + ".gpkg")
    if dst.exists():
        return f"skip {dst.name}"
    try:
        layers = [name for name, _ in pyogrio.list_layers(src) if name in TN_CLASSES]
    except Exception as e:  # noqa: BLE001 - a broken member must not stop the run
        return f"fail {src}: {e}"
    if not layers:
        dst.touch()
        return f"none {Path(src).name}"
    tmp = dst.with_suffix(".tmp.gpkg")
    tmp.unlink(missing_ok=True)
    r = subprocess.run(["ogr2ogr", "-f", "GPKG", str(tmp), src, *layers, "-nlt", "CONVERT_TO_LINEAR",
                        "-skipfailures", "--config", "NAS_NO_RELATION_LAYER", "YES"],
                       capture_output=True, text=True)
    if not tmp.exists():
        return f"fail {src}: {r.stderr[-300:]}"
    tmp.rename(dst)
    return f"ok {Path(src).name}: {len(layers)} layers"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--zip")
    ap.add_argument("--workers", type=int, default=12)
    ap.add_argument("files", nargs="*")
    a = ap.parse_args()
    out_dir = Path(a.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    files = list(a.files)
    if a.zip:
        files += [f"/vsizip/{Path(a.zip).resolve()}/{n}" for n in zipfile.ZipFile(a.zip).namelist() if n.endswith(".xml")]
    with ThreadPoolExecutor(a.workers) as ex:
        for i, msg in enumerate(ex.map(lambda f: extract(f, out_dir), files), 1):
            if not msg.startswith(("skip", "none")) or i % 100 == 0:
                print(f"[{i}/{len(files)}] {msg}", flush=True)


if __name__ == "__main__":
    main()
