"""Splits Baden-Württemberg's per-Gemarkung geometry files into buckets.

BW parcels are stored one file per Gemarkung (Flur 000), up to ~60k parcels
and 31 MB per file, which is too much to parse inside a Worker for a single
parcel. This writes, next to each file, buckets by Flurstück-Zähler:

  geo/parcels/08/<gem>/000.json  ->  geo/parcels/08/<gem>/000/<zaehler // 250>.json

The D1 rows keep their geometry_key; the Worker derives the bucket key from
the Zähler (src/lib/geometry.ts) and falls back to the whole file. Output goes
to out/r2-bw-split for upload_r2.py --src out/r2-bw-split.

  python split_bw_geometry.py
"""
from __future__ import annotations

import json
from collections import defaultdict
from pathlib import Path

BUCKET = 250  # keep in sync with src/lib/geometry.ts
SRC = Path(__file__).parent / "out" / "r2"
DST = Path(__file__).parent / "out" / "r2-bw-split"


def main() -> None:
    files = sorted((SRC / "geo" / "parcels" / "08").glob("*/*.json"))
    written = 0
    for i, f in enumerate(files, 1):
        fc = json.loads(f.read_text(encoding="utf-8"))
        buckets: dict[int, list] = defaultdict(list)
        for feat in fc.get("features", []):
            pid = feat["properties"]["id"]  # LL GGGG FFF ZZZZZ[/NNNN]
            buckets[int(pid[9:14]) // BUCKET].append(feat)
        out_dir = DST / f.relative_to(SRC).with_suffix("")
        out_dir.mkdir(parents=True, exist_ok=True)
        for b, feats in buckets.items():
            (out_dir / f"{b}.json").write_text(
                json.dumps({"type": "FeatureCollection", "features": feats},
                           separators=(",", ":"), ensure_ascii=False),
                encoding="utf-8",
            )
            written += 1
        if i % 250 == 0:
            print(f"{i}/{len(files)} files, {written} buckets", flush=True)
    print(f"done: {len(files)} files -> {written} buckets in {DST}")


if __name__ == "__main__":
    main()
