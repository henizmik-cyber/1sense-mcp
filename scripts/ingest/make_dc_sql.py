"""out/dc/{grid,site}_NN.csv -> INSERT OR REPLACE batches for the Land's shard.

  python make_dc_sql.py --land 03   ->  out/sql-dc-03/{grid,site}_NNNN.sql
"""
from __future__ import annotations

import argparse
import csv
from pathlib import Path

OUT = Path(__file__).parent / "out"
TABLES = {"grid": "parcel_grid", "site": "parcel_site"}
TEXT = {"id", "sub_osm"}
ROWS, STMTS = 200, 50


def lit(c, v):
    if v in ("", None):
        return "NULL"
    return "'" + v.replace("'", "''") + "'" if c in TEXT else v


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--land", required=True)
    land = ap.parse_args().land
    d = OUT / f"sql-dc-{land}"
    d.mkdir(parents=True, exist_ok=True)
    for old in d.glob("*.sql"):
        old.unlink()
    for kind, table in TABLES.items():
        with (OUT / "dc" / f"{kind}_{land}.csv").open(encoding="utf-8") as fh:
            r = csv.reader(fh)
            cols = next(r)
            rows = [row for row in r]
        head = f"INSERT OR REPLACE INTO {table} ({', '.join(cols)}) VALUES\n"
        stmts = [head + ",\n".join("(" + ", ".join(lit(c, v) for c, v in zip(cols, row)) + ")"
                                   for row in rows[i : i + ROWS]) + ";\n"
                 for i in range(0, len(rows), ROWS)]
        for n, i in enumerate(range(0, len(stmts), STMTS), 1):
            (d / f"{kind}_{n:04d}.sql").write_text("".join(stmts[i : i + STMTS]), encoding="utf-8")
        print(f"{land} {table}: {len(rows)} rows")


if __name__ == "__main__":
    main()
