"""R2 lookup files for searching by actual use before (and without) D1 columns:

  out/r2au/au/v1/<land+gemarkung>.json = {"<parcel id>": [au, a2, site_area_m2], ...}

One file per Gemarkung (first 6 characters of the id); src/lib/actual-use.ts
reads only the files of the Gemarkungen a search touches. R2 writes are one
Class A operation per file (well inside the free monthly allowance).

  python build_actual_use_r2.py
  set -a; source .r2.env; set +a; python upload_r2.py --src out/r2au
"""
from __future__ import annotations

import csv
import json
from collections import defaultdict
from pathlib import Path

ATTRS = Path(__file__).parent / "out" / "attrs"
OUT = Path(__file__).parent / "out" / "r2au" / "au" / "v1"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    by_prefix: dict[str, dict[str, list]] = defaultdict(dict)
    n = 0
    for r in csv.DictReader(open(ATTRS / "parcel_join.csv", encoding="utf-8")):
        by_prefix[r["id"][:6]][r["id"]] = [r["au"], r["a2"], int(r["sa"]) if r["sa"] else 0]
        n += 1
    for prefix, rows in by_prefix.items():
        (OUT / f"{prefix}.json").write_text(json.dumps(rows, separators=(",", ":")), encoding="utf-8")
    print(f"wrote {len(by_prefix)} files for {n} parcels under {OUT}")


if __name__ == "__main__":
    main()
