"""Per-parcel siting attributes (parcels >= 0.5 ha), for the data-center
persona. Two outputs per Land, kept apart on purpose:

  out/dc/grid_NN.csv  (ODbL — derived from OpenStreetMap; own D1 table
                       parcel_grid, offered under ODbL on request)
    d110_m, d220_m, d380_m  distance from the parcel edge to the nearest
                            substation of >= 110 / 220 / 380 kV
    sub_kv, sub_osm         that nearest >= 110 kV substation
  out/dc/site_NN.csv  (BfN GeoNutzV; BfG CC BY 4.0; MaStR dl-de/by-2.0)
    prot_pct   share of the parcel in strict nature protection
               (Naturschutzgebiet, Nationalpark, Nationales Naturmonument,
               Biosphärenreservat Kern-/Pflegezone)
    n2k_pct    Natura 2000 (FFH, Vogelschutz)
    lsg_pct    Landschaftsschutzgebiet
    wsg_pct    Trinkwasserschutzgebiet (BfG, as reported by the Länder)
    flood_pct  festgesetztes Überschwemmungsgebiet (BfG, as reported)
    gen_*_mw   MaStR units >= 1 MW in operation within 10 km

Nothing here is grid capacity: that is not public.

  python dc_parcels.py --lands 04 02 ...
  python dc_parcels.py --lands 04 02 ... --gen-only   (after dc_mastr.py)
"""
from __future__ import annotations

import argparse
import csv
import glob
import json
from pathlib import Path

import numpy as np
import shapely
from pyproj import Transformer

HERE = Path(__file__).parent
TILES = HERE / "out" / "tiles"
DC = HERE / "out" / "dc"
DL = HERE / "downloads" / "dc"
MIN_AREA = 5000.0
GEN_RADIUS = 10_000.0
TF = Transformer.from_crs(4326, 3035, always_xy=True)


def to3035(geoms):
    return shapely.transform(geoms, lambda c: np.column_stack(TF.transform(c[:, 0], c[:, 1])))


def read_geojsonl(path: Path):
    props, geoms = [], []
    for line in path.open(encoding="utf-8"):
        f = json.loads(line)
        props.append(f["properties"])
        geoms.append(json.dumps(f["geometry"]))
    return props, to3035(shapely.from_geojson(geoms))


def read_bfn(names: list[str], keep=None):
    geoms = []
    for n in names:
        for path in sorted(glob.glob(str(DL / "bfn" / f"{n}_*.geojson"))):
            for f in json.load(open(path, encoding="utf-8")).get("features", []):
                if f.get("geometry") and (keep is None or keep(f.get("properties") or {})):
                    geoms.append(json.dumps(f["geometry"]))
    return to3035(shapely.make_valid(shapely.from_geojson(geoms))) if geoms else np.array([])


def read_gdb(zip_name: str, layer: str):
    import geopandas as gpd

    gdf = gpd.read_file(f"/vsizip/{DL / 'bfg' / zip_name}", layer=layer).to_crs(3035)
    return shapely.make_valid(np.asarray(gdf.geometry.array))


def overlap_pct(parcels, areas, layer) -> np.ndarray:
    pct = np.zeros(len(parcels))
    if len(layer) == 0:
        return pct
    tree = shapely.STRtree(layer)
    pi, li = tree.query(parcels, predicate="intersects")
    if len(pi):
        inter = shapely.area(shapely.intersection(parcels[pi], layer[li]))
        np.add.at(pct, pi, inter)
    return np.minimum(100, np.round(100 * pct / np.maximum(areas, 1)))


def load_layers():
    strict_zone = lambda p: str(p.get("ZONIERUNG") or "").startswith(  # noqa: E731
        ("Kernzone", "Pflegezone"))
    layers = {
        "prot": np.concatenate([
            read_bfn(["Naturschutzgebiete", "Nationalparke", "Nationale_Naturmonumente"]),
            read_bfn(["Biosphaerenreservate_Zonierung"], keep=strict_zone)]),
        "n2k": read_bfn(["Fauna_Flora_Habitat_Gebiete", "Vogelschutzgebiete"]),
        "lsg": read_bfn(["Landschaftsschutzgebiete"]),
        "wsg": read_gdb("wsg_de.gdb.zip", "AM_drinkingWaterProtectionArea_DE"),
        "flood": read_gdb("uesg_de.gdb.zip", "AM_floodplain_DE"),
    }
    for k, v in layers.items():
        print(f"layer {k}: {len(v)} polygons", flush=True)
    subs_p, subs_g = read_geojsonl(DC / "substations.geojsonl")
    kv = np.array([p.get("kv") or 0 for p in subs_p])
    return layers, (subs_p, subs_g, kv), load_gen()


def load_gen():
    if not (DC / "generation.geojsonl").exists():
        return None
    gp, gg = read_geojsonl(DC / "generation.geojsonl")
    return np.array([p["group"] for p in gp]), np.array([p["mw"] for p in gp]), gg


def load_parcels(land: str):
    sfx = "" if land == "05" else f"_{land}"
    ids, geoms = [], []
    for line in (TILES / f"parcels{sfx}.ndjson").open(encoding="utf-8"):
        i = line.index(',"geometry":')
        props = json.loads(line[line.index('"properties":') + 13 : i])
        if (props.get("area_m2") or 0) >= MIN_AREA:
            ids.append(props["id"])
            geoms.append(line[i + 12 : line.rindex("}")])
    parcels = shapely.make_valid(to3035(shapely.from_geojson(geoms, on_invalid="ignore")))
    ok = ~shapely.is_missing(parcels)
    ids = [x for x, o in zip(ids, ok) if o]
    parcels = parcels[ok]
    print(f"{land}: {len(ids)} parcels >= 0.5 ha", flush=True)
    return ids, parcels


GEN_GROUPS = ("wind", "solar", "other")


def gen_totals(parcels, gen) -> dict:
    cols = {g: np.zeros(len(parcels)) for g in GEN_GROUPS}
    if gen is not None:
        groups, mw, gg = gen
        tree = shapely.STRtree(gg)
        pi, gi = tree.query(shapely.centroid(parcels), predicate="dwithin", distance=GEN_RADIUS)
        for name in cols:
            m = groups[gi] == name
            np.add.at(cols[name], pi[m], mw[gi[m]])
    return cols


def regen_land(land: str, gen) -> None:
    """Recomputes only gen_*_mw: rewrites site_NN.csv and writes the changed
    rows to genfix_NN.csv (for an UPDATE instead of a full reload)."""
    ids, parcels = load_parcels(land)
    cols = gen_totals(parcels, gen)
    new = {pid: [f"{round(float(cols[c][k]), 1)}" for c in GEN_GROUPS] for k, pid in enumerate(ids)}
    path = DC / f"site_{land}.csv"
    with path.open(encoding="utf-8") as fh:
        rows = list(csv.reader(fh))
    head, changed = rows[0], []
    at = [head.index(f"gen_{c}_mw") for c in GEN_GROUPS]
    for row in rows[1:]:
        vals = new.get(row[0])
        if vals is None:
            continue
        if any(abs(float(row[i] or 0) - float(v)) > 0.05 for i, v in zip(at, vals)):
            changed.append([row[0], *vals])
        for i, v in zip(at, vals):
            row[i] = v
    with path.open("w", newline="", encoding="utf-8") as fh:
        csv.writer(fh).writerows(rows)
    with (DC / f"genfix_{land}.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["id", *[f"gen_{c}_mw" for c in GEN_GROUPS]])
        w.writerows(changed)
    print(f"{land}: {len(changed)} of {len(rows) - 1} rows changed", flush=True)


def run_land(land: str, layers, subs, gen) -> None:
    ids, parcels = load_parcels(land)
    areas = shapely.area(parcels)

    # Substation distances (edge to point) per voltage class.
    subs_p, subs_g, kv = subs
    dist = {}
    near110 = None
    for t in (110, 220, 380):
        sel = np.nonzero(kv >= t)[0]
        if not len(sel):
            dist[t] = np.full(len(ids), np.nan)
            continue
        tree = shapely.STRtree(subs_g[sel])
        pi, si = tree.query_nearest(parcels, return_distance=False, all_matches=False)
        d = np.full(len(ids), np.nan)
        d[pi] = shapely.distance(parcels[pi], subs_g[sel][si])
        dist[t] = d
        if t == 110:
            near110 = np.full(len(ids), -1)
            near110[pi] = sel[si]
    DC.mkdir(parents=True, exist_ok=True)
    with (DC / f"grid_{land}.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["id", "d110_m", "d220_m", "d380_m", "sub_kv", "sub_osm"])
        for k, pid in enumerate(ids):
            j = near110[k] if near110 is not None else -1
            w.writerow([pid] + [None if np.isnan(dist[t][k]) else int(round(dist[t][k]))
                                for t in (110, 220, 380)]
                       + ([subs_p[j].get("kv"), subs_p[j].get("osm")] if j >= 0 else [None, None]))

    pct = {k: overlap_pct(parcels, areas, v) for k, v in layers.items()}
    gen_cols = gen_totals(parcels, gen)
    with (DC / f"site_{land}.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["id", "prot_pct", "n2k_pct", "lsg_pct", "wsg_pct", "flood_pct",
                    "gen_wind_mw", "gen_solar_mw", "gen_other_mw"])
        for k, pid in enumerate(ids):
            w.writerow([pid] + [int(pct[c][k]) for c in ("prot", "n2k", "lsg", "wsg", "flood")]
                       + ([round(float(gen_cols[c][k]), 1) for c in ("wind", "solar", "other")]
                          if gen is not None else [None, None, None]))
    print(f"{land}: done", flush=True)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--lands", nargs="+", required=True)
    ap.add_argument("--gen-only", action="store_true",
                    help="recompute only gen_*_mw from generation.geojsonl")
    a = ap.parse_args()
    if a.gen_only:
        gen = load_gen()
        for land in a.lands:
            regen_land(land, gen)
        return
    layers, subs, gen = load_layers()
    for land in a.lands:
        run_land(land, layers, subs, gen)


if __name__ == "__main__":
    main()
