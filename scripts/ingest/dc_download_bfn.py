"""Downloads BfN protected areas (WFS, GeoJSON, WGS84) for the siting layer.

Source: Bundesamt für Naturschutz, geodienste.bfn.de/ogc/wfs/schutzgebiet,
GeoNutzV (commercial use allowed), "© Bundesamt für Naturschutz (BfN) <Jahr>";
the service notes "Nicht für Planungszwecke geeignet".

  python dc_download_bfn.py  ->  downloads/dc/bfn/<type>_NNNN.geojson
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import requests

URL = "https://geodienste.bfn.de/ogc/wfs/schutzgebiet"
TYPES = ["Naturschutzgebiete", "Nationalparke", "Nationale_Naturmonumente",
         "Fauna_Flora_Habitat_Gebiete", "Vogelschutzgebiete", "Biosphaerenreservate_Zonierung",
         "Landschaftsschutzgebiete"]
OUT = Path(__file__).parent / "downloads" / "dc" / "bfn"
PAGE = 1000


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for t in TYPES:
        start, page = 0, 0
        while True:
            dest = OUT / f"{t}_{page:04d}.geojson"
            if not dest.exists():
                params = {"SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
                          "TYPENAMES": f"schutzgebiet:{t}", "OUTPUTFORMAT": "GEOJSON",
                          "SRSNAME": "EPSG:4326", "COUNT": PAGE, "STARTINDEX": start}
                for attempt in range(6):
                    try:
                        r = requests.get(URL, params=params, timeout=(30, 600),
                                         headers={"User-Agent": "1sense-ingest/1.0"})
                        r.raise_for_status()
                        json.loads(r.content)
                        dest.write_bytes(r.content)
                        break
                    except (requests.RequestException, ValueError):
                        time.sleep(10 * 2 ** attempt)
                else:
                    raise SystemExit(f"failed: {t} page {page}")
                time.sleep(1)
            n = len(json.loads(dest.read_bytes()).get("features", []))
            print(f"{t} page {page}: {n}", flush=True)
            if n < PAGE:
                break
            start += n
            page += 1


if __name__ == "__main__":
    main()
