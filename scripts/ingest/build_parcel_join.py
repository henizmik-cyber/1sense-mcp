"""One CSV of extra parcel tile attributes for `tile-join -c`:

  id    parcel id (join key)
  au    dominant actual use (derive_actual_use*.py)
  ap    its share in % (only when < 95)
  a2    second use covering >= 20 %
  pk    car-park m² on the parcel (only when > 0)
  site  site id of touching parcels with the same use family (derive_sites.py)
  sn    parcels in that site
  sa    site area m²

tile-join supports a single -c file and writes empty cells as empty strings,
so blanks stay short. Länder without actual use are simply absent.

  python build_parcel_join.py            # all Länder with out/attrs/actual_NN.csv
  tile-join -o parcels_vN.pmtiles --force -q --no-tile-size-limit -pk \\
    -c out/attrs/parcel_join.csv parcels_vM.pmtiles
"""
from __future__ import annotations

import csv
import glob
from pathlib import Path

ATTRS = Path(__file__).parent / "out" / "attrs"


def main() -> None:
    out = ATTRS / "parcel_join.csv"
    n = 0
    with out.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["id", "au", "ap", "a2", "pk", "site", "sn", "sa"])
        for path in sorted(glob.glob(str(ATTRS / "actual_[0-9][0-9].csv"))):
            land = Path(path).stem[-2:]
            site_path = ATTRS / f"site_of_{land}.csv"
            sites = {}
            if site_path.exists():
                sites = {r["id"]: (r["site"], r["sn"], r["sa"]) for r in csv.DictReader(open(site_path, encoding="utf-8"))}
            for r in csv.DictReader(open(path, encoding="utf-8")):
                ap = int(r["au_pct"])
                pk = int(r["park_m2"])
                s = sites.get(r["id"], ("", "", ""))
                w.writerow([r["id"], r["au"], ap if ap < 95 else "", r["au2"], pk if pk > 0 else "", *s])
                n += 1
            print(f"{land}: {len(sites)} parcels in sites, running total {n}", flush=True)
    print(f"wrote {out} ({n} parcels)")


if __name__ == "__main__":
    main()
