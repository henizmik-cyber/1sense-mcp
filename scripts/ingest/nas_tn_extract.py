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


PREFILTER = False
FORCE_NAS = False  # Hessen's NBA exports are only opened as NAS when forced (-if NAS)


def list_tn_layers(src: str) -> list[str]:
    if not FORCE_NAS:
        return [name for name, _ in pyogrio.list_layers(src) if name in TN_CLASSES]
    out = subprocess.run(["ogrinfo", "-ro", "-q", "-if", "NAS", src], capture_output=True, text=True).stdout
    names = [ln.split(":", 1)[1].strip().split(" (")[0] for ln in out.splitlines() if ln[:1].isdigit() and ":" in ln]
    return [n for n in names if n in TN_CLASSES]


def prefilter(src: str, dst: Path) -> int:
    """Copy a pretty-printed NAS file keeping only TN objects (Hessen: 198 GB of
    XML of which TN is a small part). Objects are the children of wfs:Insert,
    one tag per line; lines outside them (header, closing tags) are kept."""
    assert src.startswith("/vsizip/")
    zpath, member = src[len("/vsizip/"):].split(".zip/", 1)
    keep_names = {f"<adv:{c} ".encode() for c in TN_CLASSES} | {f"<{c} ".encode() for c in TN_CLASSES}
    kept = 0
    depth_obj = None
    skipping = False
    with zipfile.ZipFile(zpath + ".zip") as z, z.open(member) as fin, open(dst, "wb") as fout:
        in_insert = False
        for line in fin:
            body = line.lstrip(b"\t ")
            depth = len(line) - len(body)
            if depth_obj is None:
                fout.write(line)
                if body.startswith(b"<wfs:Insert"):
                    in_insert = True
                elif in_insert and body.startswith(b"<"):
                    pass
                if in_insert and not body.startswith(b"<wfs:Insert"):
                    depth_obj = depth
                    # first object: decide like the rest
                    skipping = not any(body.startswith(k) for k in keep_names)
                    if skipping:
                        fout.seek(fout.tell() - len(line))
                        fout.truncate()
                    else:
                        kept += 1
                continue
            if depth == depth_obj and body.startswith(b"</"):
                if not skipping:
                    fout.write(line)
                skipping = False
                continue
            if depth == depth_obj and body.startswith(b"<"):
                skipping = not any(body.startswith(k) for k in keep_names)
                if not skipping:
                    kept += 1
                    fout.write(line)
                continue
            if depth < depth_obj or not skipping:
                fout.write(line)
    return kept


def extract(src: str, out_dir: Path) -> str:
    dst = out_dir / (Path(src).stem + ".gpkg")
    if dst.exists():
        return f"skip {dst.name}"
    tmp_xml = None
    if PREFILTER:
        tmp_xml = out_dir / (Path(src).stem + ".tn.xml")
        if prefilter(src, tmp_xml) == 0:
            tmp_xml.unlink(missing_ok=True)
            dst.touch()
            return f"none {Path(src).name}"
        src = str(tmp_xml)
    try:
        layers = list_tn_layers(src)
    except Exception as e:  # noqa: BLE001 - a broken member must not stop the run
        return f"fail {src}: {e}"
    if not layers:
        dst.touch()
        return f"none {Path(src).name}"
    tmp = dst.with_suffix(".tmp.gpkg")
    tmp.unlink(missing_ok=True)
    r = subprocess.run(["ogr2ogr", *(["-if", "NAS"] if FORCE_NAS else []), "-f", "GPKG", str(tmp), src, *layers, "-nlt", "CONVERT_TO_LINEAR",
                        "-skipfailures", "--config", "NAS_NO_RELATION_LAYER", "YES"],
                       capture_output=True, text=True)
    if tmp_xml:
        tmp_xml.unlink(missing_ok=True)
        Path(str(tmp_xml)[:-4] + ".gfs").unlink(missing_ok=True)
    if not tmp.exists():
        return f"fail {src}: {r.stderr[-300:]}"
    tmp.rename(dst)
    return f"ok {Path(src).name}: {len(layers)} layers"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--zip")
    ap.add_argument("--workers", type=int, default=12)
    ap.add_argument("--force-nas", action="store_true")
    ap.add_argument("--prefilter", action="store_true", help="keep only TN objects before GDAL (implies --force-nas)")
    ap.add_argument("files", nargs="*")
    a = ap.parse_args()
    global FORCE_NAS, PREFILTER
    FORCE_NAS = a.force_nas or a.prefilter
    PREFILTER = a.prefilter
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
