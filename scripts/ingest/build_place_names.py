"""Builds the place-name lookup tables (migrations/0003) from the parcel SQL
chunks the Land ingests wrote (out/sql, out/sql-NN).

  municipalities: every distinct (land, municipality) with search keys, so
                  search_parcels can resolve "Hannover" to
                  "Hannover, Landeshauptstadt".
  gemarkungen:    (land, gemarkung_nr) -> name, from parcels that carry a
                  name, plus any extra name files given with --gemarkungen
                  (CSV land,gemarkung_nr,name) for Länder whose parcel source
                  carries only the number.

Writes out/sql-places/*.sql for load_d1.sh (DB_NAME=onesense).

  python build_place_names.py [--gemarkungen extra.csv ...]
"""
from __future__ import annotations

import argparse
import csv
import io
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

OUT = Path(__file__).parent / "out"
ROWS_PER_FILE = 5000
ROWS_PER_STATEMENT = 200  # D1 rejects long statements (SQLITE_TOOBIG)


def normalize(s: str) -> str:
    return " ".join(s.strip().lower().split())


PREFIX = re.compile(r"^(stadtgemeinde|stadt|gemeinde|hansestadt|universitätsstadt|"
                    r"landeshauptstadt|flecken|markt|samtgemeinde) ")


def search_keys(name: str) -> list[str]:
    """Mirror of src/lib/places.ts searchKeys."""
    full = normalize(name)
    keys = [full]
    comma = full.split(",")[0].strip()
    if comma and comma not in keys:
        keys.append(comma)
    paren = comma.split(" (")[0].strip()
    if paren and paren not in keys:
        keys.append(paren)
    for k in list(keys):
        bare = PREFIX.sub("", k)
        if bare and bare not in keys:
            keys.append(bare)
    return keys


KREIS_PREFIX = re.compile(r"^(landkreis|kreisfreie stadt|stadtkreis|kreis|region|"
                          r"städteregion|regionalverband|bezirk) ")


def kreis_keys(name: str) -> list[str]:
    """'Landkreis Region Hannover' -> also 'region hannover', 'hannover'."""
    keys = [normalize(name)]
    while True:
        bare = KREIS_PREFIX.sub("", keys[-1])
        if bare == keys[-1] or not bare:
            return keys
        keys.append(bare)


def parse_values_line(line: str) -> list[str | None] | None:
    line = line.strip()
    if not line.startswith("("):
        return None
    body = line[1:]
    for end in ("),", ");", ")"):
        if body.endswith(end):
            body = body[: -len(end)]
            break
    row = next(csv.reader(io.StringIO(body), quotechar="'", skipinitialspace=True))
    return [None if v == "NULL" else v for v in row]


def q(s: str) -> str:
    return "'" + s.replace("'", "''") + "'"


def write_chunks(name: str, header: str, rows: list[str]) -> int:
    d = OUT / "sql-places"
    d.mkdir(parents=True, exist_ok=True)
    n = 0
    for i in range(0, len(rows), ROWS_PER_FILE):
        n += 1
        part = rows[i : i + ROWS_PER_FILE]
        stmts = [
            header + "\n" + ",\n".join(part[j : j + ROWS_PER_STATEMENT]) + ";\n"
            for j in range(0, len(part), ROWS_PER_STATEMENT)
        ]
        (d / f"{name}_{n:04d}.sql").write_text("".join(stmts), encoding="utf-8")
    return n


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--gemarkungen", nargs="*", default=[], type=Path)
    args = ap.parse_args()

    munis: set[tuple[str, str]] = set()
    kreise: set[tuple[str, str, str]] = set()  # (land, kreis, municipality)
    gem_names: dict[tuple[str, str], Counter] = defaultdict(Counter)
    missing: Counter = Counter()
    dirs = sorted(p for p in OUT.iterdir() if p.is_dir() and (p.name == "sql" or (p.name.startswith("sql-") and p.name[4:].isdigit())))
    for d in dirs:
        for f in sorted(d.glob("parcels_*.sql")):
            with f.open(encoding="utf-8") as fh:
                for line in fh:
                    row = parse_values_line(line)
                    if not row or len(row) < 9:
                        continue
                    land, gnr, gname, muni = row[1], row[2], row[3], row[7]
                    if muni:
                        munis.add((land, muni))
                        if row[8]:
                            kreise.add((land, row[8], muni))
                    if gname:
                        gem_names[(land, gnr)][gname] += 1
                    else:
                        missing[(land, gnr)] += 1
        print(f"{d.name}: {len(munis)} municipalities so far", file=sys.stderr)

    for path in args.gemarkungen:
        with path.open(encoding="utf-8") as fh:
            for r in csv.DictReader(fh):
                gem_names[(r["land"], r["gemarkung_nr"])][r["name"]] += 1_000_000

    m_rows = sorted(
        f"({q(land)}, {q(name)}, {q(k)})" for land, name in munis for k in search_keys(name)
    )
    g_rows = [
        f"({q(land)}, {q(nr)}, {q(c.most_common(1)[0][0])})"
        for (land, nr), c in sorted(gem_names.items())
    ]
    k_rows = sorted(
        f"({q(land)}, {q(kreis)}, {q(muni)}, {q(k)})"
        for land, kreis, muni in kreise for k in kreis_keys(kreis)
    )
    write_chunks(
        "kreise",
        "INSERT OR REPLACE INTO kreise (land, kreis, municipality, search_key) VALUES", k_rows,
    )
    nm = write_chunks(
        "municipalities",
        "INSERT OR REPLACE INTO municipalities (land, name, search_key) VALUES", m_rows,
    )
    ng = write_chunks(
        "gemarkungen", "INSERT OR REPLACE INTO gemarkungen (land, gemarkung_nr, name) VALUES", g_rows,
    )
    still = Counter(land for (land, nr) in missing if (land, nr) not in gem_names)
    print(f"municipalities: {len(munis)} names, {len(m_rows)} keys, {nm} files", file=sys.stderr)
    print(f"gemarkungen: {len(g_rows)} names, {ng} files", file=sys.stderr)
    print(f"Gemarkungen still without a name, per Land: {dict(sorted(still.items()))}", file=sys.stderr)


if __name__ == "__main__":
    main()
