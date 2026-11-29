"""Turns out/attrs/attrs_NN.csv into batched UPDATE statements for the
Land's D1 shard (migration 0002 shard / 0004 main adds the columns):

  out/sql-attrs-NN/attrs_NNNN.sql  ->  DB_NAME=<shard> ./load_d1.sh remote out/sql-attrs-NN

UPDATE … FROM (VALUES …) writes only the new columns, so no existing index
entry is rewritten. Rows with nothing derived are skipped.

  python make_attr_sql.py --land 03
  python make_attr_sql.py --land 06 --changed-from old/attrs_06.csv
      only rows that differ from an earlier run (a BRW refresh rewrites a
      few columns of most rows; unchanged rows cost writes for nothing)
"""
from __future__ import annotations

import argparse
import csv
from pathlib import Path

OUT = Path(__file__).parent / "out"
ROWS_PER_STATEMENT = 150  # D1 caps statement length
STATEMENTS_PER_FILE = 100
COLS = ["use_class", "brw_eur_m2", "brw_stand", "est_land_value_eur", "bldg_count",
        "bldg_footprint_m2", "bldg_floor_area_m2", "bldg_height_m"]
TEXT = {"id", "use_class", "brw_stand"}


def lit(col: str, v: str) -> str:
    if v == "" or v is None:
        return "NULL"
    if col in TEXT:
        return "'" + v.replace("'", "''") + "'"
    return v


def statement(rows: list[dict]) -> str:
    values = ",\n".join(
        "(" + ", ".join(lit(c, r[c]) for c in ["id", *COLS]) + ")" for r in rows)
    sets = ", ".join(f"{c} = v.column{i + 2}" for i, c in enumerate(COLS))
    return (f"UPDATE parcels SET {sets}\nFROM (VALUES\n{values}\n) AS v\n"
            f"WHERE parcels.id = v.column1;\n")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--land", required=True)
    ap.add_argument("--changed-from", type=Path)
    a = ap.parse_args()
    land = a.land
    before: dict[str, tuple] = {}
    if a.changed_from:
        with a.changed_from.open(encoding="utf-8") as fh:
            before = {r["id"]: tuple(r[c] for c in COLS) for r in csv.DictReader(fh)}
    d = OUT / f"sql-attrs-{land}"
    d.mkdir(parents=True, exist_ok=True)
    for old in d.glob("attrs_*.sql"):
        old.unlink()
    batch, stmts, files, n = [], [], 0, 0

    def flush_file():
        nonlocal stmts, files
        if stmts:
            files += 1
            (d / f"attrs_{files:04d}.sql").write_text("".join(stmts), encoding="utf-8")
            stmts = []

    with (OUT / "attrs" / f"attrs_{land}.csv").open(encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            if before and before.get(r["id"]) == tuple(r[c] for c in COLS):
                continue
            if all(r[c] == "" for c in COLS):
                continue
            batch.append(r)
            n += 1
            if len(batch) == ROWS_PER_STATEMENT:
                stmts.append(statement(batch))
                batch = []
                if len(stmts) == STATEMENTS_PER_FILE:
                    flush_file()
    if batch:
        stmts.append(statement(batch))
    flush_file()
    print(f"{land}: {n} rows -> {files} files in {d}")


if __name__ == "__main__":
    main()
