import {
  type Envelope,
  type ToolContext,
  err,
  ok,
} from "../lib/types.js";
import {
  BAVARIA_NOTE,
  COVERED_NOTE,
  coverageForCity,
  coverageForLandPrefix,
  coverageNoteForLandPrefix,
  coverageStatusForLand,
} from "../lib/coverage.js";
import { mapLink } from "../lib/geo.js";
import { parseParcelId } from "../lib/parcel-id.js";
import { allParcelDbs, dbForLand } from "../lib/shards.js";
import { fillGemarkungNames, resolveKreis, resolveMunicipalities } from "../lib/places.js";
import { parcelGeometry } from "../lib/geometry.js";
import {
  CAPACITY_NOTE,
  EXCLUSIONS,
  type Exclusion,
  type Siting,
  type SitingRow,
  SITING_JOIN,
  toSiting,
} from "../lib/siting.js";

interface ParcelRow extends SitingRow {
  id: string;
  land: string;
  gemarkung_nr: string;
  gemarkung_name: string | null;
  flur: string;
  zaehler: string;
  nenner: string | null;
  municipality: string | null;
  kreis: string | null;
  area_m2: number | null;
  centroid_lat: number | null;
  centroid_lng: number | null;
  minx: number | null;
  miny: number | null;
  maxx: number | null;
  maxy: number | null;
  geometry_key: string | null;
  // Derived filter attributes (migration 0004 main / 0002 shards).
  use_class?: string | null;
  brw_eur_m2?: number | null;
  brw_stand?: string | null;
  est_land_value_eur?: number | null;
  bldg_count?: number | null;
  bldg_footprint_m2?: number | null;
  bldg_floor_area_m2?: number | null;
  bldg_height_m?: number | null;
}

export interface ParcelSummary {
  id: string;
  size_m2: number | null;
  municipality: string | null;
  kreis: string | null;
  gemarkung: string | null;
  flur: string;
  /** Use of the Bodenrichtwert zone the parcel lies in, not its actual use. */
  asset_class: string | null;
  brw_eur_m2: number | null;
  brw_stand: string | null;
  /** area × Bodenrichtwert: an estimate, not a price. */
  est_land_value_eur: number | null;
  /** From LoD2 3D buildings; null where the Land has no LoD2 data loaded. */
  buildings: {
    count: number;
    footprint_m2: number;
    est_floor_area_m2: number;
    max_height_m: number;
  } | null;
  /** Siting attributes for parcels >= 0.5 ha; null for smaller parcels. */
  siting: Siting | null;
  centroid: { lat: number; lng: number } | null;
  map_link: string | null;
}

function toSummary(row: ParcelRow): ParcelSummary {
  const hasCentroid = row.centroid_lat !== null && row.centroid_lng !== null;
  return {
    id: row.id,
    size_m2: row.area_m2,
    municipality: row.municipality,
    kreis: row.kreis,
    gemarkung: row.gemarkung_name ?? row.gemarkung_nr,
    flur: row.flur,
    asset_class: row.use_class ?? null,
    brw_eur_m2: row.brw_eur_m2 ?? null,
    brw_stand: row.brw_stand ?? null,
    est_land_value_eur: row.est_land_value_eur ?? null,
    buildings:
      row.bldg_count === null || row.bldg_count === undefined
        ? null
        : {
            count: row.bldg_count,
            footprint_m2: row.bldg_footprint_m2 ?? 0,
            est_floor_area_m2: row.bldg_floor_area_m2 ?? 0,
            max_height_m: row.bldg_height_m ?? 0,
          },
    siting: toSiting(row),
    centroid: hasCentroid
      ? { lat: row.centroid_lat as number, lng: row.centroid_lng as number }
      : null,
    map_link: hasCentroid
      ? mapLink(row.centroid_lat as number, row.centroid_lng as number)
      : null,
  };
}

export const ASSET_CLASSES = [
  "residential",
  "mixed",
  "commercial",
  "special",
  "public",
  "agricultural",
  "forest",
  "other",
] as const;

/** Sort keys -> column, direction. NULLs always sort last. */
export const SORTS = {
  area_desc: ["area_m2", "DESC"],
  area_asc: ["area_m2", "ASC"],
  brw_desc: ["brw_eur_m2", "DESC"],
  brw_asc: ["brw_eur_m2", "ASC"],
  value_desc: ["est_land_value_eur", "DESC"],
  value_asc: ["est_land_value_eur", "ASC"],
  floor_area_desc: ["bldg_floor_area_m2", "DESC"],
  floor_area_asc: ["bldg_floor_area_m2", "ASC"],
  substation_asc: ["d110_m", "ASC"],
} as const;
export type SortKey = keyof typeof SORTS;

/** Largest bbox searched without a city/Kreis: 1° × 1° (~70 × 110 km). */
const MAX_BBOX_DEG2 = 1;

export interface SearchParcelsArgs {
  city?: string;
  kreis?: string;
  bbox?: number[];
  min_m2?: number;
  max_m2?: number;
  asset_class?: string[];
  min_brw_eur_m2?: number;
  max_brw_eur_m2?: number;
  min_land_value_eur?: number;
  max_land_value_eur?: number;
  min_floor_area_m2?: number;
  max_floor_area_m2?: number;
  has_building?: boolean;
  max_substation_km?: number;
  min_substation_kv?: number;
  exclude?: string[];
  sort?: SortKey;
  zoning?: string;
  limit?: number;
}

const RANGES: [keyof SearchParcelsArgs, string, ">=" | "<="][] = [
  ["min_m2", "area_m2", ">="],
  ["max_m2", "area_m2", "<="],
  ["min_brw_eur_m2", "brw_eur_m2", ">="],
  ["max_brw_eur_m2", "brw_eur_m2", "<="],
  ["min_land_value_eur", "est_land_value_eur", ">="],
  ["max_land_value_eur", "est_land_value_eur", "<="],
  ["min_floor_area_m2", "bldg_floor_area_m2", ">="],
  ["max_floor_area_m2", "bldg_floor_area_m2", "<="],
];

export async function searchParcels(
  ctx: ToolContext,
  args: SearchParcelsArgs,
): Promise<Envelope<unknown>> {
  if (!args.city && !args.bbox && !args.kreis) {
    return err(
      "invalid_arguments",
      "Provide `city` (e.g. \"Köln\"), `kreis` (e.g. \"Region Hannover\") or `bbox` [minLng, minLat, maxLng, maxLat].",
    );
  }
  if (args.bbox && args.bbox.length !== 4) {
    return err(
      "invalid_arguments",
      "`bbox` must be [minLng, minLat, maxLng, maxLat] in WGS84.",
    );
  }
  if (args.bbox && !args.city && !args.kreis) {
    const [minLng, minLat, maxLng, maxLat] = args.bbox;
    if ((maxLng - minLng) * (maxLat - minLat) > MAX_BBOX_DEG2) {
      return err(
        "invalid_arguments",
        "`bbox` is too large (max 1° × 1°, about 70 × 110 km). Narrow it, or search by `city` or `kreis`.",
      );
    }
  }
  const sort: SortKey = args.sort && args.sort in SORTS ? args.sort : "area_desc";
  const classes = (args.asset_class ?? []).filter((c) =>
    (ASSET_CLASSES as readonly string[]).includes(c),
  );

  for (const place of [args.city, args.kreis]) {
    if (!place) continue;
    const verdict = coverageForCity(place);
    if (verdict) {
      return ok(verdict.coverage, { count: 0, parcels: [] }, verdict.note);
    }
  }

  // City / Kreis: resolve to the exact stored Gemeinde names (suffix-proof,
  // e.g. "Hannover" -> "Hannover, Landeshauptstadt"; a Kreis -> its
  // Gemeinden) and search only the shards that hold them, through the
  // municipality index. An unknown city falls back to the old
  // case-insensitive Gemeinde/Gemarkung match on every shard.
  let targets: { db: D1Database; names: string[] | null }[] =
    allParcelDbs(ctx.env).map((db) => ({ db, names: null }));
  let unresolvedKreis = false;
  const place = args.city ?? args.kreis;
  if (place) {
    let matches = args.city
      ? await resolveMunicipalities(ctx.env, args.city).catch(() => [])
      : await resolveKreis(ctx.env, args.kreis as string).catch(() => []);
    if (args.city && args.kreis && matches.length > 0) {
      // Both given: the city, restricted to that Kreis.
      const inKreis = new Set(
        (await resolveKreis(ctx.env, args.kreis).catch(() => [])).map((m) => `${m.land}|${m.name}`),
      );
      matches = matches.filter((m) => inKreis.has(`${m.land}|${m.name}`));
    }
    if (matches.length > 0) {
      const byDb = new Map<D1Database, string[]>();
      for (const m of matches) {
        const db = dbForLand(ctx.env, m.land);
        if (!db) continue;
        byDb.set(db, [...(byDb.get(db) ?? []), m.name]);
      }
      targets = [...byDb.entries()].map(([db, names]) => ({ db, names }));
    } else if (!args.city) {
      unresolvedKreis = true;
      targets = [];
    }
  }

  const conditions: string[] = [];
  const binds: (string | number)[] = [];
  if (args.bbox) {
    const [minLng, minLat, maxLng, maxLat] = args.bbox;
    conditions.push(
      "centroid_lng >= ? AND centroid_lng <= ? AND centroid_lat >= ? AND centroid_lat <= ?",
    );
    binds.push(minLng, maxLng, minLat, maxLat);
  }
  for (const [arg, col, op] of RANGES) {
    const v = args[arg];
    if (typeof v === "number") {
      conditions.push(`${col} ${op} ?`);
      binds.push(v);
    }
  }
  if (classes.length > 0) {
    conditions.push(`use_class IN (${classes.map(() => "?").join(", ")})`);
    binds.push(...classes);
  }
  if (args.has_building === true) conditions.push("bldg_count > 0");
  if (args.has_building === false) conditions.push("bldg_count = 0");
  // Siting: substation distance per voltage class, exclusion areas.
  const kv = [380, 220, 110].find((k) => (args.min_substation_kv ?? 110) >= k) ?? 110;
  const distCol = `d${kv}_m`;
  if (typeof args.max_substation_km === "number") {
    conditions.push(`g.${distCol} <= ?`);
    binds.push(args.max_substation_km * 1000);
  }
  const exclusions = (args.exclude ?? []).filter((e): e is Exclusion => e in EXCLUSIONS);
  for (const e of exclusions) conditions.push(`s.${EXCLUSIONS[e]} = 0`);
  const siting = typeof args.max_substation_km === "number" || exclusions.length > 0 ||
    sort === "substation_asc";
  const limit = Math.min(Math.max(args.limit ?? 20, 1), 100);
  const [sortColBase, sortDir] = SORTS[sort];
  const sortCol = sort === "substation_asc" ? distCol : sortColBase;

  // Parcels are sharded by Länder group: fan the search out and merge.
  const perShard = await Promise.all(
    targets.map(({ db, names }) => {
      const conds = [...conditions];
      const b: (string | number)[] = [];
      if (names) {
        conds.unshift(`municipality IN (${names.map(() => "?").join(", ")})`);
        b.push(...names);
      } else if (args.city) {
        conds.unshift("(municipality = ? COLLATE NOCASE OR gemarkung_name = ? COLLATE NOCASE)");
        b.push(args.city.trim(), args.city.trim());
      }
      b.push(...binds, limit);
      const sql = `${SITING_JOIN} WHERE ${conds.join(" AND ")}
         ORDER BY ${sortCol} IS NULL, ${sortCol} ${sortDir} LIMIT ?`;
      return db
        .prepare(sql)
        .bind(...b)
        .all<ParcelRow>()
        .then((r) => r.results)
        .catch(() => [] as ParcelRow[]);
    }),
  );
  const key = (r: ParcelRow) => (r as unknown as Record<string, number | null>)[sortCol];
  const results = perShard
    .flat()
    .sort((a, b) => {
      const x = key(a);
      const y = key(b);
      if (x === null || x === undefined) return y === null || y === undefined ? 0 : 1;
      if (y === null || y === undefined) return -1;
      return sortDir === "DESC" ? y - x : x - y;
    })
    .slice(0, limit);
  await fillGemarkungNames(ctx.env, results);

  // One Land in the result set → its status; several (or none) → "DE".
  const lands = [...new Set(results.map((r) => r.land))];
  const searchCoverage =
    lands.length === 1 ? coverageStatusForLand(lands[0]) : "DE";

  const notes: string[] = [COVERED_NOTE, DERIVED_NOTE];
  if (args.zoning) {
    notes.push(
      "`zoning` filter was ignored — no result was filtered by it. Zoning (Bauleitplan) data covers only part of Germany, so it is not used as a search filter; call get_zoning for a parcel to see its plan and Festsetzungen where published.",
    );
  }
  if (args.has_building !== undefined || args.min_floor_area_m2 !== undefined ||
      args.max_floor_area_m2 !== undefined || sort.startsWith("floor_area")) {
    notes.push(
      "Building filters only match Länder with LoD2 data loaded (all covered Länder except Saarland and Thüringen for now); parcels there have buildings = null and are excluded.",
    );
  }
  if (siting) {
    notes.push(
      `Siting filters apply to parcels of at least 0.5 ha only. ${CAPACITY_NOTE} Substation distances derive from OpenStreetMap (ODbL) and can miss unmapped or untagged substations; protected-area data is not for planning purposes.`,
    );
  }
  if (unresolvedKreis) {
    notes.push(`No Kreis named "${args.kreis}" in the ingested data.`);
  } else if (results.length === 0 && place) {
    notes.push(
      `No parcels found for "${place}" with these filters. Either the name does not match a Gemeinde/Gemarkung/Kreis in the ingested data, the filters exclude everything, or that area is not loaded yet.`,
    );
  }

  return ok(
    searchCoverage,
    { count: results.length, sort, parcels: results.map(toSummary) },
    notes.join(" "),
  );
}

/** Explains the derived fields every search result carries. */
export const DERIVED_NOTE =
  "asset_class is the use of the Bodenrichtwert zone the parcel lies in (BRW-zone use, not the parcel's actual use) and is null where no open BRW exists; est_land_value_eur = size × Bodenrichtwert, an estimate, not a price; buildings come from LoD2 3D models, with floor area estimated at 3 m per storey.";

export interface GetParcelArgs {
  parcel_id: string;
}

export async function getParcel(
  ctx: ToolContext,
  args: GetParcelArgs,
): Promise<Envelope<unknown>> {
  const parsed = parseParcelId(args.parcel_id);
  if (!parsed) {
    return err(
      "invalid_arguments",
      `Could not parse "${args.parcel_id}" as a Flurstückskennzeichen (expected e.g. "05 2601 007 00123" or "052601007001230000").`,
    );
  }

  const coverage = coverageForLandPrefix(parsed.land);
  const db = dbForLand(ctx.env, parsed.land);
  if (coverage === "not-available" || coverage === "not-covered" || !db) {
    return ok(coverage, null, coverageNoteForLandPrefix(parsed.land));
  }

  const row = await db
    .prepare(`${SITING_JOIN} WHERE p.id = ?`)
    .bind(parsed.normalized)
    .first<ParcelRow>();
  if (!row) {
    return err(
      "no_data",
      `No parcel with id ${parsed.normalized} in the ingested data. ${COVERED_NOTE}`,
    );
  }

  // Neighbors: approximate, via overlapping expanded bounding boxes.
  let neighbors: ParcelSummary[] = [];
  if (row.minx !== null) {
    const pad = 0.00015; // ~10-15 m
    const { results } = await db.prepare(
      `SELECT * FROM parcels
       WHERE id != ? AND minx <= ? AND maxx >= ? AND miny <= ? AND maxy >= ?
       LIMIT 12`,
    )
      .bind(
        row.id,
        (row.maxx as number) + pad,
        (row.minx as number) - pad,
        (row.maxy as number) + pad,
        (row.miny as number) - pad,
      )
      .all<ParcelRow>();
    await fillGemarkungNames(ctx.env, [row, ...results]);
    neighbors = results.map(toSummary);
  } else {
    await fillGemarkungNames(ctx.env, [row]);
  }

  // Geometry: stored per Flur in R2; pick this parcel's feature out of the file.
  const { geometry, note: geometryNote } = await parcelGeometry(ctx.env, row);

  return ok(
    coverage,
    {
      ...toSummary(row),
      gemarkung_nr: row.gemarkung_nr,
      zaehler: row.zaehler,
      nenner: row.nenner,
      bbox:
        row.minx !== null
          ? [row.minx, row.miny, row.maxx, row.maxy]
          : null,
      geometry,
      geometry_note: geometryNote,
      neighbors,
      neighbors_note:
        "Neighbors are approximate (bounding-box adjacency), not exact topological neighbors.",
    },
    COVERED_NOTE,
  );
}

const DEFAULT_GRZ = 0.4;
const FLOORS_LOW = 2;
const FLOORS_HIGH = 3;

export async function estimateBuildable(
  ctx: ToolContext,
  args: GetParcelArgs,
): Promise<Envelope<unknown>> {
  const parsed = parseParcelId(args.parcel_id);
  if (!parsed) {
    return err(
      "invalid_arguments",
      `Could not parse "${args.parcel_id}" as a Flurstückskennzeichen.`,
    );
  }
  const coverage = coverageForLandPrefix(parsed.land);
  const db = dbForLand(ctx.env, parsed.land);
  if (coverage === "not-available" || coverage === "not-covered" || !db) {
    return ok(coverage, null, coverageNoteForLandPrefix(parsed.land));
  }

  const row = await db.prepare(
    "SELECT id, area_m2, municipality FROM parcels WHERE id = ?",
  )
    .bind(parsed.normalized)
    .first<{ id: string; area_m2: number | null; municipality: string | null }>();
  if (!row || row.area_m2 === null) {
    return err(
      "no_data",
      `No parcel (or no area) for id ${parsed.normalized} in the ingested data.`,
    );
  }

  const footprint = row.area_m2 * DEFAULT_GRZ;
  return ok(
    coverage,
    {
      parcel_id: row.id,
      municipality: row.municipality,
      area_m2: row.area_m2,
      estimate: {
        gfa_m2_low: Math.round(footprint * FLOORS_LOW),
        gfa_m2_high: Math.round(footprint * FLOORS_HIGH),
      },
      assumptions: {
        grz: DEFAULT_GRZ,
        floors: [FLOORS_LOW, FLOORS_HIGH],
        basis:
          "Default GRZ and floor counts only — no B-Plan/XPlanung zoning and no LoD2 building heights are ingested in v1.",
      },
      disclaimer:
        "ESTIMATE ONLY. This is a rough gross-floor-area estimate from default density values. It is not a statement about actual building rights; §34 BauGB / B-Plan rules decide those.",
    },
    COVERED_NOTE,
  );
}
