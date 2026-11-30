"""Turns out/attrs/actual_NN.csv (+ site_of_NN.csv) into batched UPDATE
statements for the Land's D1 database (migration 0010 main / 0004 shard adds
the columns). Writes SQL files only; loading them is a separate, paced step:

  out/sql-actual-NN/actual_NNNN.sql  ->  DB_NAME=<db> ./load_d1.sh remote out/sql-actual-NN

Cost: one row write per parcel (no index on these columns). D1 includes
50M row writes per month on Workers Paid; the whole country is ~45M, so a
free load has to be spread over the monthly allowance (--max-rows caps one
run; --skip resumes after the rows already loaded).

  python make_actual_use_sql.py --land 05 --max-rows 9000000
"""
from __future__ import annotations

import argparse
import csv
from pathlib import Path

OUT = Path(__file__).parent / "out"
ROWS_PER_STATEMENT = 150
STATEMENTS_PER_FILE = 100
COLS = ["actual_use", "actual_use_pct", "actual_use2", "parking_m2", "site_id", "site_parcels", "site_area_m2"]
TEXT = {"id", "actual_use", "actual_use2", "site_id"}


def lit(col: str, v: str | None) -> str:
    if v is None or v == "":
        return "NULL"
    if col in TEXT:
        return "'" + v.replace("'", "''") + "'"
    return v


def statement(rows: list[dict]) -> str:
    values = ",\n".join("(" + ", ".join(lit(c, r.get(c)) for c in ["id", *COLS]) + ")" for r in rows)
    sets = ", ".join(f"{c} = v.column{i + 2}" for i, c in enumerate(COLS))
    return f"UPDATE parcels SET {sets}\nFROM (VALUES\n{values}\n) AS v\nWHERE parcels.id = v.column1;\n"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--land", required=True)
    ap.add_argument("--skip", type=int, default=0, help="rows already loaded")
    ap.add_argument("--max-rows", type=int, default=0, help="stop after this many rows (0 = all)")
    a = ap.parse_args()
    attrs = OUT / "attrs"
    sites = {}
    sp = attrs / f"site_of_{a.land}.csv"
    if sp.exists():
        sites = {r["id"]: r for r in csv.DictReader(open(sp, encoding="utf-8"))}
    d = OUT / f"sql-actual-{a.land}"
    d.mkdir(parents=True, exist_ok=True)
    for old in d.glob("actual_*.sql"):
        old.unlink()
    batch: list[dict] = []
    stmts: list[str] = []
    files = n = 0

    def flush_file() -> None:
        nonlocal stmts, files
        if stmts:
            (d / f"actual_{files:04d}.sql").write_text("".join(stmts), encoding="utf-8")
            files += 1
            stmts = []

    for i, r in enumerate(csv.DictReader(open(attrs / f"actual_{a.land}.csv", encoding="utf-8"))):
        if i < a.skip:
            continue
        if a.max_rows and n >= a.max_rows:
            break
        s = sites.get(r["id"], {})
        batch.append({"id": r["id"], "actual_use": r["au"], "actual_use_pct": r["au_pct"],
                      "actual_use2": r["au2"], "parking_m2": r["park_m2"] if r["park_m2"] != "0" else "",
                      "site_id": s.get("site", ""), "site_parcels": s.get("sn", ""), "site_area_m2": s.get("sa", "")})
        n += 1
        if len(batch) == ROWS_PER_STATEMENT:
            stmts.append(statement(batch))
            batch = []
            if len(stmts) == STATEMENTS_PER_FILE:
                flush_file()
    if batch:
        stmts.append(statement(batch))
    flush_file()
    print(f"{a.land}: {n} rows (= row writes) in {files} files under {d}")


if __name__ == "__main__":
    main()
