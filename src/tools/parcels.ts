import { LAND_NAMES } from "../lib/coverage.js";
import { ACTUAL_USES, ACTUAL_USE_LIVE, ACTUAL_USE_SEARCH, actualUseCondition, actualUseCoverageNote, actualUseFacts, actualUsePostFilter,
  type ActualUseFacts } from "../lib/actual-use.js";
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
import { type ResultRow, parcelMapUrl, resultSetUrl, storeResultSet } from "../lib/result-sets.js";
import { creditsForLandPrefixes } from "../sources-page.js";
import { type SearchWarning, landsInBox, searchWarnings } from "../lib/search-warnings.js";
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
  /** Squared distance in degrees of latitude, radius searches only. */
  dist2?: number | null;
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
  // Actual use and sites (migration 0010 main / 0004 shards).
  actual_use?: string | null;
  actual_use_pct?: number | null;
  actual_use2?: string | null;
  parking_m2?: number | null;
  site_id?: string | null;
  site_parcels?: number | null;
  site_area_m2?: number | null;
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
  /** Use recorded in the cadastre (ALKIS), not zoning; absent where not loaded. */
  actual_use?: ActualUseFacts;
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
  /** Radius searches only: centroid distance from the search centre. */
  distance_km?: number;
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
    ...(actualUseFacts(row) ? { actual_use: actualUseFacts(row) } : {}),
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
    // Opens this parcel's panel on 1sensedata.com/map.
    map_link: hasCentroid
      ? parcelMapUrl(row.id, row.centroid_lat as number, row.centroid_lng as number)
      : null,
    ...(typeof row.dist2 === "number"
      ? { distance_km: Math.round(Math.sqrt(row.dist2) * KM_PER_DEG_LAT * 100) / 100 }
      : {}),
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
  distance_asc: ["dist2", "ASC"],
} as const;
export type SortKey = keyof typeof SORTS;

/** Largest bbox searched without a city/Kreis: 1° × 1° (~70 × 110 km). */
const MAX_BBOX_DEG2 = 1;
/** Radius search around a point or postcode centre. */
export const MAX_RADIUS_KM = 200;
const DEFAULT_RADIUS_KM = 5;
/** Above this radius, results are nearest-first only. */
export const WIDE_RADIUS_KM = 25;
const KM_PER_DEG_LAT = 110.574;

export interface SearchParcelsArgs {
  city?: string;
  kreis?: string;
  bbox?: number[];
  /** [lng, lat]; with radius_km: parcels whose centroid lies within the radius. */
  center?: number[];
  radius_km?: number;
  /** German 5-digit postcode; its area's centre becomes `center`. */
  postcode?: string;
  min_m2?: number;
  max_m2?: number;
  asset_class?: string[];
  /** Actual use per cadastre (only while ACTUAL_USE_LIVE). */
  actual_use?: string[];
  /** Parcel plus touching same-use parcels at least this large (m²). */
  min_site_m2?: number;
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

/** Internal options for callers other than the MCP tool (the map's chat search). */
export interface SearchOptions {
  /** Stored as the result set's source. */
  source?: string;
  /** Read this many candidates per shard before `postFilter` narrows them (max 2000). */
  candidateLimit?: number;
  /** Runs on the candidates before they are cut to `limit` and stored. */
  postFilter?: (rows: ParcelRow[]) => Promise<{ rows: ParcelRow[]; warnings?: SearchWarning[] }>;
}

export async function searchParcels(
  ctx: ToolContext,
  args: SearchParcelsArgs,
  opts: SearchOptions = {},
): Promise<Envelope<unknown>> {
  if (ACTUAL_USE_SEARCH === "r2" && !opts.postFilter &&
      ((args.actual_use?.length ?? 0) > 0 || typeof args.min_site_m2 === "number")) {
    const wanted = (args.actual_use ?? []).filter((u) => (ACTUAL_USES as readonly string[]).includes(u));
    opts = actualUsePostFilter(ctx.env.GEO, wanted, args.min_site_m2, LAND_NAMES, opts.source ?? "mcp:search_parcels");
  }
  if (!args.city && !args.bbox && !args.kreis && !args.center && !args.postcode) {
    return err(
      "invalid_arguments",
      "Provide `city` (e.g. \"Köln\"), `kreis` (e.g. \"Region Hannover\"), `bbox` [minLng, minLat, maxLng, maxLat], `postcode` (e.g. \"51063\") or `center` [lng, lat] with `radius_km`.",
    );
  }
  // Radius search: a postcode resolves to its area's centre.
  let center: [number, number] | null = null;
  let postcodeNote: string | null = null;
  let postcodeLabel: string | null = null;
  if (args.postcode) {
    const plz = args.postcode.trim();
    const row = /^\d{5}$/.test(plz)
      ? await ctx.env.DB.prepare(
          "SELECT cx, cy, context FROM places WHERE kind = 'plz' AND code = ? LIMIT 1",
        ).bind(plz).first<{ cx: number; cy: number; context: string }>().catch(() => null)
      : null;
    if (!row || row.cx === null) {
      return err("invalid_arguments", `Unknown postcode "${args.postcode}" (expected a German 5-digit PLZ).`);
    }
    center = [row.cx, row.cy];
    postcodeLabel = row.context;
    postcodeNote = `Postcode ${plz} (${row.context}): radius measured from the centre of the postcode area (OpenStreetMap, ODbL; a GeoNames point, CC BY 4.0, where OSM has no area).`;
  } else if (args.center) {
    const [lng, lat] = args.center;
    if (args.center.length !== 2 || !Number.isFinite(lng) || !Number.isFinite(lat) ||
        lng < 5 || lng > 16 || lat < 47 || lat > 56) {
      return err("invalid_arguments", "`center` must be [lng, lat] in WGS84, inside Germany.");
    }
    center = [lng, lat];
  }
  const radiusKm = center ? Math.min(Math.max(args.radius_km ?? DEFAULT_RADIUS_KM, 0.05), MAX_RADIUS_KM) : null;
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
  const sort: SortKey = args.sort && args.sort in SORTS && (args.sort !== "distance_asc" || center)
    ? args.sort
    : center ? "distance_asc" : "area_desc";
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
  let placeLands: string[] | null = null;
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
      placeLands = [...new Set(matches.map((m) => m.land))];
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
  // Radius: bbox prefilter on the centroid index, then a flat-earth distance
  // (no trig in SQL; error well under 1 % at <= 25 km). dist2 is in squared
  // degrees of latitude.
  let select = SITING_JOIN;
  let radiusClause = (_r: number): { conds: string[]; binds: number[] } => ({ conds: [], binds: [] });
  if (center) {
    const [lng0, lat0] = center;
    const kx = Math.cos((lat0 * Math.PI) / 180) * (111.32 / KM_PER_DEG_LAT);
    const dist = `((p.centroid_lng - (${lng0})) * ${kx}) * ((p.centroid_lng - (${lng0})) * ${kx}) + ` +
      `(p.centroid_lat - (${lat0})) * (p.centroid_lat - (${lat0}))`;
    select = SITING_JOIN.replace("FROM parcels p", `, (${dist}) AS dist2 FROM parcels p`);
    radiusClause = (r) => {
      const dLat = r / KM_PER_DEG_LAT;
      const dLng = dLat / kx;
      return {
        conds: [
          "centroid_lng >= ? AND centroid_lng <= ? AND centroid_lat >= ? AND centroid_lat <= ?",
          `(${dist}) <= ?`,
        ],
        binds: [lng0 - dLng, lng0 + dLng, lat0 - dLat, lat0 + dLat, dLat * dLat],
      };
    };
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
  const uses = ACTUAL_USE_LIVE
    ? (args.actual_use ?? []).filter((u) => (ACTUAL_USES as readonly string[]).includes(u))
    : [];
  if (uses.length > 0) {
    const c = actualUseCondition(uses);
    conditions.push(c.sql);
    binds.push(...c.binds);
  }
  if (ACTUAL_USE_LIVE && typeof args.min_site_m2 === "number") {
    conditions.push("MAX(COALESCE(site_area_m2, 0), COALESCE(area_m2, 0)) >= ?");
    binds.push(args.min_site_m2);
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
  // More candidates when a post-filter narrows them afterwards.
  const sqlLimit = opts.postFilter ? Math.max(limit, Math.min(opts.candidateLimit ?? limit, 2000)) : limit;
  const [sortColBase, sortDir] = SORTS[sort];
  const sortCol = sort === "substation_asc" ? distCol : sortColBase;

  // Wide circles (> 25 km) hold millions of parcels: only nearest-first
  // scales there (it widens step by step and stops at `limit` hits). Sorting
  // a third of Germany by value or area would need per-column indexes.
  if (radiusKm !== null && radiusKm > WIDE_RADIUS_KM && sort !== "distance_asc") {
    return err(
      "invalid_arguments",
      `Radius searches above ${WIDE_RADIUS_KM} km are sorted nearest first (sort distance_asc); sort ${sort} works up to ${WIDE_RADIUS_KM} km. All filters apply at any radius.`,
    );
  }
  const orderBy = `${sortCol} IS NULL, ${sortCol} ${sortDir}`;
  // Big parcels in a wide circle: few rows pass the size filter shard-wide
  // (~100k >= 5 ha per shard), so walk the size index instead of the
  // centroid index, which would visit every parcel in the circle.
  const sizeIndexFrom = (r: number) =>
    r > WIDE_RADIUS_KM && (args.min_m2 ?? 0) >= 50_000
      ? select.replace("FROM parcels p", "FROM parcels p INDEXED BY idx_parcels_area")
      : select;

  // Parcels are sharded by Länder group: fan the search out and merge.
  const key = (r: ParcelRow) => (r as unknown as Record<string, number | null>)[sortCol];
  let failedShards = 0;
  const runAt = async (r: number | null): Promise<ParcelRow[]> => {
    failedShards = 0;
    const rc = r === null ? { conds: [], binds: [] } : radiusClause(r);
    const perShard = await Promise.all(
      targets.map(({ db, names }) => {
        const conds = [...rc.conds, ...conditions];
        const b: (string | number)[] = [];
        if (names) {
          conds.unshift(`municipality IN (${names.map(() => "?").join(", ")})`);
          b.push(...names);
        } else if (args.city) {
          conds.unshift("(municipality = ? COLLATE NOCASE OR gemarkung_name = ? COLLATE NOCASE)");
          b.push(args.city.trim(), args.city.trim());
        }
        b.push(...rc.binds, ...binds, sqlLimit);
        const sql = `${r === null ? select : sizeIndexFrom(r)} WHERE ${conds.join(" AND ")}
           ORDER BY ${orderBy} LIMIT ?`;
        return db
          .prepare(sql)
          .bind(...b)
          .all<ParcelRow>()
          .then((res) => res.results)
          .catch((e: unknown) => {
            console.error("search_parcels shard query failed", String(e).slice(0, 300));
            failedShards++;
            return [] as ParcelRow[];
          });
      }),
    );
    return perShard
      .flat()
      .sort((a, b) => {
        const x = key(a);
        const y = key(b);
        if (x === null || x === undefined) return y === null || y === undefined ? 0 : 1;
        if (y === null || y === undefined) return -1;
        return sortDir === "DESC" ? y - x : x - y;
      })
      .slice(0, sqlLimit);
  };
  // Nearest-first radius searches widen step by step: once a smaller circle
  // holds `limit` matches they are the nearest overall, and the big circle
  // (hundreds of thousands of parcels in a city) is never sorted.
  let results: ParcelRow[] = [];
  if (radiusKm === null) {
    results = await runAt(null);
  } else if (sort === "distance_asc") {
    const steps = [1, 3, 10, 25, 50, 100, 200].filter((x) => x < radiusKm).concat([radiusKm]);
    for (const r of steps) {
      results = await runAt(r);
      if (results.length >= sqlLimit) break;
    }
  } else {
    results = await runAt(radiusKm);
  }
  const extraWarnings: SearchWarning[] = [];
  if (opts.postFilter) {
    const pf = await opts.postFilter(results);
    results = pf.rows.slice(0, limit);
    extraWarnings.push(...(pf.warnings ?? []));
  }
  await fillGemarkungNames(ctx.env, results);

  // One Land in the result set → its status; several (or none) → "DE".
  const lands = [...new Set(results.map((r) => r.land))];
  const searchCoverage =
    lands.length === 1 ? coverageStatusForLand(lands[0]) : "DE";

  const notes: string[] = [COVERED_NOTE, DERIVED_NOTE];
  // `zoning` and buildability caveats are structured warnings (see below).
  if (args.has_building !== undefined || args.min_floor_area_m2 !== undefined ||
      args.max_floor_area_m2 !== undefined || sort.startsWith("floor_area")) {
    notes.push(
      "Building filters only match Länder with LoD2 data loaded (all covered Länder except Thüringen for now); parcels there have buildings = null and are excluded.",
    );
  }
  if (classes.length > 0) notes.push(actualUseCoverageNote(LAND_NAMES));
  if (siting) {
    notes.push(
      `Siting filters apply to parcels of at least 0.5 ha only. ${CAPACITY_NOTE} Substation distances derive from OpenStreetMap (ODbL) and can miss unmapped or untagged substations; protected-area data is not for planning purposes.`,
    );
  }
  if (failedShards > 0) {
    notes.push(
      "Part of the search area could not be searched in time (too many parcels); results may be incomplete. Use a smaller radius or add filters (size, asset class, value).",
    );
  }
  if (center && radiusKm !== null) {
    notes.push(
      `${postcodeNote ? postcodeNote + " " : ""}Radius ${radiusKm} km around [${center[0]}, ${center[1]}] (max ${MAX_RADIUS_KM} km), measured to each parcel's centroid; distance_km per result.`,
    );
  }
  if (unresolvedKreis) {
    notes.push(`No Kreis named "${args.kreis}" in the ingested data.`);
  } else if (results.length === 0 && place) {
    notes.push(
      `No parcels found for "${place}" with these filters. Either the name does not match a Gemeinde/Gemarkung/Kreis in the ingested data, the filters exclude everything, or that area is not loaded yet.`,
    );
  }

  // Which Länder the search area touches: the resolved city/Kreis, else the
  // search box or radius (Gemeinde bboxes), else the Länder of the results.
  let areaLands: string[] = placeLands ?? [];
  if (!placeLands) {
    let box: [number, number, number, number] | null = null;
    if (args.bbox) box = args.bbox as [number, number, number, number];
    else if (center && radiusKm !== null) {
      const dLat = radiusKm / KM_PER_DEG_LAT;
      const dLng = dLat / Math.cos((center[1] * Math.PI) / 180);
      box = [center[0] - dLng, center[1] - dLat, center[0] + dLng, center[1] + dLat];
    }
    areaLands = box ? await landsInBox(ctx.env.DB, box).catch(() => []) : [];
  }
  if (!areaLands.length) areaLands = lands;
  const warnings: SearchWarning[] = [...searchWarnings({
    ...args,
    asset_class: classes,
    sort,
    lands: areaLands,
    failedShards,
  }), ...extraWarnings];

  const parcels = results.map(toSummary);
  // The siting source notes are the same for every parcel: state them once
  // (keeps large results within what chat clients accept).
  const sitingSources = hoistSitingSources(parcels);
  // Hand the result set to the map: one link that opens all matches
  // highlighted and listed. A failed write never fails the search.
  let mapUrl: string | null = null;
  if (parcels.length) {
    try {
      const { limit: _l, ...criteria } = args;
      const id = await storeResultSet(ctx.env.DB, {
        source: opts.source ?? "mcp:search_parcels",
        criteria: { ...criteria, sort },
        // The map shows these too: warnings first, then the coverage notes.
        coverage_note: [...warnings.map((w) => w.text), ...notes].join(" "),
        rows: parcels.map(toResultRow),
      });
      mapUrl = resultSetUrl(id);
      notes.push(`Open all ${parcels.length} results highlighted on the map: ${mapUrl}`);
    } catch (e) {
      console.error("result set not stored", e);
    }
  }
  // Warnings come right after `ok`, ahead of everything else, so they are
  // the first thing an assistant reads.
  return {
    ok: true,
    ...(warnings.length ? { warnings } : {}),
    coverage: searchCoverage,
    coverage_note: notes.join(" "),
    data: {
      count: parcels.length,
      sort,
      ...(center && radiusKm !== null
        ? { search_area: { center: { lng: center[0], lat: center[1] }, radius_km: radiusKm,
            ...(args.postcode ? { postcode: args.postcode.trim(), postcode_area: postcodeLabel } : {}) } }
        : {}),
      map_url: mapUrl,
      // Required attribution for the Länder these parcels come from.
      credits: creditsForLandPrefixes(new Set(parcels.map((p) => p.id.slice(0, 2)))),
      ...(sitingSources ? { siting_sources: sitingSources } : {}),
      parcels,
    },
  };
}

/** Moves the per-parcel siting `source` / `grid_capacity` texts to one
 * shared object; returns null when no parcel carries siting data. */
function hoistSitingSources(parcels: ParcelSummary[]): Record<string, string> | null {
  let out: Record<string, string> | null = null;
  for (const p of parcels) {
    const si = p.siting as unknown as Record<string, unknown> | null;
    if (!si) continue;
    out ??= {};
    for (const key of ["substations", "constraints_pct", "generation_within_10km_mw"]) {
      const part = si[key] as { source?: string } | null | undefined;
      if (part && typeof part.source === "string") {
        out[key] ??= part.source;
        delete part.source;
      }
    }
    if (typeof si.grid_capacity === "string") {
      out.grid_capacity ??= si.grid_capacity;
      delete si.grid_capacity;
    }
  }
  return out;
}

function toResultRow(p: ParcelSummary): ResultRow {
  return {
    id: p.id,
    lat: p.centroid?.lat ?? null,
    lng: p.centroid?.lng ?? null,
    size_m2: p.size_m2,
    municipality: p.municipality,
    gemarkung: p.gemarkung,
    flur: p.flur,
    asset_class: p.asset_class,
    brw_eur_m2: p.brw_eur_m2,
    est_land_value_eur: p.est_land_value_eur,
    bldg_count: p.buildings?.count ?? null,
    floor_area_m2: p.buildings?.est_floor_area_m2 ?? null,
    sub110_km: p.siting?.substations?.nearest_km["110kv"] ?? null,
    distance_km: p.distance_km ?? null,
  };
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
