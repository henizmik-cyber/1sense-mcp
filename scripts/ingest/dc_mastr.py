"""Generation units from the Marktstammdatenregister (Bundesnetzagentur,
dl-de/by-2.0: "Datenquelle: Marktstammdatenregister, © Bundesnetzagentur")
for the siting layer: units of >= 1 MW gross capacity, in operation, with
published coordinates (the register withholds them for small units).

No unit names are kept: units may be registered under private persons.

  python dc_mastr.py downloads/dc/mastr/Gesamtdatenexport.zip
    -> out/dc/generation.geojsonl  {group: wind|solar|other, mw, carrier}
"""
from __future__ import annotations

import json
import re
import sys
import zipfile
from pathlib import Path

from lxml import etree

OUT = Path(__file__).parent / "out" / "dc" / "generation.geojsonl"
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


def main() -> None:
    zf = zipfile.ZipFile(sys.argv[1])
    cat = catalog(zf)
    in_operation = {k for k, v in cat.items() if (v or "").strip() == "In Betrieb"}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    n = 0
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
                        if kw >= MIN_KW and lon and lat and status in in_operation:
                            x, y = float(lon), float(lat)
                            if x > y:  # documentation hints at swapped axes in places
                                x, y = y, x
                            if 5 < x < 16 and 47 < y < 56:
                                out.write(json.dumps({"type": "Feature", "properties": {
                                    "group": group, "mw": round(kw / 1000, 2),
                                    "carrier": cat.get(el.findtext("Energietraeger") or "")},
                                    "geometry": {"type": "Point", "coordinates": [x, y]}},
                                    ensure_ascii=False) + "\n")
                                n += 1
                    except ValueError:
                        pass
                    el.clear()
            print(f"{name}: {n} units so far", flush=True)
    print(f"done: {n} units >= 1 MW in operation with coordinates")


if __name__ == "__main__":
    main()
