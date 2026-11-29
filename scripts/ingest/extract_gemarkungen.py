"""Extracts Gemarkung number -> name for Länder whose parcel source carries
only the number, into a CSV (land,gemarkung_nr,name) for
build_place_names.py --gemarkungen.

  nas   <zip-or-dir ...>  AX_Gemarkung catalog objects in NAS/ALKIS XML
                          (Hamburg, Hessen, Sachsen); zips may be nested.
  inspire <zip-or-gml ...> 2nd-order cp:CadastralZoning features (Gemarkung
                          level) in INSPIRE CP GML (Rheinland-Pfalz).
  slwfs                   the same, fetched from the Saarland INSPIRE WFS.
  thfeed                  Thüringen ATOM feed entry titles "Name (16NNNN)".

  python extract_gemarkungen.py nas downloads/hh downloads/he_nas -o out/gem_nas.csv
"""
from __future__ import annotations

import argparse
import csv
import html
import io
import re
import sys
import zipfile
from pathlib import Path
from typing import IO, Iterator

import requests

UA = {"User-Agent": "1sense-ingest/1.0"}
CHUNK = 8 << 20

NAS_OBJ = re.compile(rb"<(?:\w+:)?AX_Gemarkung[ >].*?</(?:\w+:)?AX_Gemarkung>", re.S)
NAS_NAME = re.compile(rb"<(?:\w+:)?bezeichnung>([^<]+)<")
NAS_LAND = re.compile(rb"<(?:\w+:)?land>(\d\d)<")
NAS_NR = re.compile(rb"<(?:\w+:)?gemarkungsnummer>(\d+)<")

CZ_OBJ = re.compile(rb"<cp:CadastralZoning[ >].*?</cp:CadastralZoning>", re.S)
CZ_LEVEL2 = re.compile(rb"CadastralZoningLevelValue/2ndOrder")
CZ_REF = re.compile(rb"<cp:nationalCadastalZoningReference>(\d+)<")
CZ_TEXT = re.compile(rb"<gn:text>([^<]+)<")


def scan(stream: IO[bytes], obj: re.Pattern, start_tag: bytes) -> Iterator[bytes]:
    """Yields regex matches of `obj` from a byte stream, chunk by chunk."""
    buf = b""
    while True:
        chunk = stream.read(CHUNK)
        if not chunk:
            break
        buf += chunk
        last = 0
        for m in obj.finditer(buf):
            yield m.group(0)
            last = m.end()
        # Keep an unfinished object (or a possible split start tag) for later.
        i = buf.rfind(start_tag, last)
        buf = buf[max(i - 64, last):] if i >= 0 else buf[-(len(start_tag) + 64):]
    for m in obj.finditer(buf):
        yield m.group(0)


def open_streams(path: Path) -> Iterator[tuple[str, IO[bytes]]]:
    if path.is_dir():
        for p in sorted(path.rglob("*")):
            if p.is_file() and p.suffix.lower() in (".zip", ".xml", ".gml"):
                yield from open_streams(p)
        return
    if path.suffix.lower() == ".zip":
        yield from _zip_streams(str(path), zipfile.ZipFile(path))
    else:
        with path.open("rb") as fh:
            yield str(path), fh


def _zip_streams(label: str, zf: zipfile.ZipFile) -> Iterator[tuple[str, IO[bytes]]]:
    for info in zf.infolist():
        name = info.filename.lower()
        if name.endswith(".zip"):
            with zf.open(info) as inner:
                # Nested zips need seeking: spool to memory if small, else disk.
                data = io.BytesIO(inner.read()) if info.file_size < (1 << 30) else _spool(inner)
                yield from _zip_streams(f"{label}/{info.filename}", zipfile.ZipFile(data))
        elif name.endswith((".xml", ".gml")):
            with zf.open(info) as fh:
                yield f"{label}/{info.filename}", fh


def _spool(fh: IO[bytes]) -> IO[bytes]:
    import tempfile

    t = tempfile.TemporaryFile(dir=Path(__file__).parent / "out")
    while b := fh.read(CHUNK):
        t.write(b)
    t.seek(0)
    return t


def nas(paths: list[Path]) -> dict[tuple[str, str], str]:
    found: dict[tuple[str, str], str] = {}
    for p in paths:
        for label, fh in open_streams(p):
            n0 = len(found)
            for obj in scan(fh, NAS_OBJ, b"AX_Gemarkung"):
                # The name sits outside the <schluessel> block; read both.
                name, land, nr = NAS_NAME.search(obj), NAS_LAND.search(obj), NAS_NR.search(obj)
                if name and land and nr:
                    found[(land.group(1).decode(), nr.group(1).decode().zfill(4))] = html.unescape(
                        name.group(1).decode("utf-8").strip())
            if len(found) > n0:
                print(f"  {label}: +{len(found) - n0}", file=sys.stderr)
    return found


def _cz_name(obj: bytes) -> tuple[str, str, str] | None:
    if not CZ_LEVEL2.search(obj):
        return None
    ref, text = CZ_REF.search(obj), CZ_TEXT.search(obj)
    if not ref or not text:
        return None
    r = ref.group(1).decode()
    if len(r) < 6:
        return None
    return r[:2], r[2:6], html.unescape(text.group(1).decode("utf-8").strip())


def inspire(paths: list[Path]) -> dict[tuple[str, str], str]:
    found: dict[tuple[str, str], str] = {}
    for p in paths:
        for label, fh in open_streams(p):
            for obj in scan(fh, CZ_OBJ, b"<cp:CadastralZoning"):
                hit = _cz_name(obj)
                if hit:
                    found[(hit[0], hit[1])] = hit[2]
            print(f"  {label}: {len(found)} Gemarkungen", file=sys.stderr)
    return found


def slwfs(numbers: list[str]) -> dict[tuple[str, str], str]:
    base = ("https://geoportal.saarland.de/gdi-sl/inspirewfs_Flurstuecke_Grundstuecke_ALKIS"
            "?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature"
            "&NAMESPACES=xmlns(cp,http://inspire.ec.europa.eu/schemas/cp/4.0)&RESOURCEID=")
    found: dict[tuple[str, str], str] = {}
    for i in range(0, len(numbers), 40):
        ids = ",".join(f"CadastralZoning_10{n}" for n in numbers[i : i + 40])
        r = requests.get(base + ids, headers=UA, timeout=(30, 300))
        r.raise_for_status()
        for m in CZ_OBJ.finditer(r.content):
            hit = _cz_name(m.group(0))
            if hit:
                found[(hit[0], hit[1])] = hit[2]
        print(f"  SL {i + 40}/{len(numbers)}: {len(found)}", file=sys.stderr)
    return found


def thfeed() -> dict[tuple[str, str], str]:
    feed = requests.get(
        "https://www.geoproxy.geoportal-th.de/inspire-dl/atom/DataSet/"
        "DataSet_0fe95724-6a09-47d3-afcb-d31d14a72598.xml", headers=UA, timeout=(30, 300)).text
    found = {}
    for name, key in re.findall(r"<title>([^<]+?) \((16\d{4})\)</title>", feed):
        found[(key[:2], key[2:])] = html.unescape(name.strip())
    return found


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("mode", choices=["nas", "inspire", "slwfs", "thfeed"])
    ap.add_argument("paths", nargs="*", help="inputs (nas/inspire) or Gemarkung numbers (slwfs)")
    ap.add_argument("-o", "--out", required=True, type=Path)
    a = ap.parse_args()
    if a.mode == "nas":
        found = nas([Path(p) for p in a.paths])
    elif a.mode == "inspire":
        found = inspire([Path(p) for p in a.paths])
    elif a.mode == "slwfs":
        found = slwfs(a.paths)
    else:
        found = thfeed()
    with a.out.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["land", "gemarkung_nr", "name"])
        for (land, nr), name in sorted(found.items()):
            w.writerow([land, nr, name])
    print(f"{a.mode}: {len(found)} Gemarkungen -> {a.out}", file=sys.stderr)


if __name__ == "__main__":
    main()
