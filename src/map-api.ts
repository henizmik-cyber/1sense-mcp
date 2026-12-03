/** HTTP endpoints behind 1sensedata.com/map: the PMTiles range proxy and the
 * parcel-facts API the map panel calls. The page itself lives in map-page.ts.
 *
 * Rate limits (documented decision): tile requests are NOT rate-limited —
 * they are static range reads from R2 and a panning user issues hundreds of
 * them. The parcel API gets its own budget (MAP_API_DAILY_LIMIT, separate
 * "map:" key) so map clicks never consume the MCP tool budget and vice versa.
 */

import { parseParcelId } from "./lib/parcel-id.js";
import { dbForLand } from "./lib/shards.js";
import { getBodenrichtwert } from "./tools/bodenrichtwert.js";
import { sha256Hex } from "./lib/hash.js";
import { fillGemarkungNames } from "./lib/places.js";
import { searchPlaces } from "./lib/place-search.js";
import { fetchPanoramaxPicture, nearestStreetImage } from "./lib/street-imagery.js";
import { loadResultSet } from "./lib/result-sets.js";
import { LIKELY_TSO, SITING_JOIN, type SitingRow, TSO_LINKS, toSiting } from "./lib/siting.js";
import { type SearchParcelsArgs, type SortKey, searchParcels } from "./tools/parcels.js";
import { ANON_PARCEL_LIMIT, MAP_API_DAILY_LIMIT, checkAndCountRateLimit } from "./lib/ratelimit.js";
import { type ZoningResult, zoningAtPoint, zoningNoteForLand } from "./lib/zoning.js";
import type { ToolContext } from "./lib/types.js";
import Anthropic from "@anthropic-ai/sdk";
import { ASK_MAX_CHARS, parseAsk, toSearchArgs } from "./lib/ask.js";
import { actualUsePostFilter } from "./lib/actual-use.js";
import { LAND_NAMES } from "./lib/coverage.js";
import { authConfigured, userIdFrom } from "./lib/auth.js";
import { planFor } from "./account-api.js";

/**
 * True if this anonymous visitor may open this parcel: one they opened today
 * already, or a new one while under ANON_PARCEL_LIMIT. Stores only hashes
 * (address hash, and a hash of address + parcel), deleted with the other
 * counters after 7 days.
 */
export async function allowAnonParcel(env: Env, ipHash: string, parcelId: string, now = new Date()): Promise<boolean> {
  const day = now.toISOString().slice(0, 10);
  const seenKey = "pcs:" + (await sha256Hex(ipHash + ":" + parcelId));
  const seen = await env.DB.prepare("SELECT 1 FROM rate_limits WHERE ip_hash = ? AND day = ?").bind(seenKey, day).first();
  if (seen) return true;
  const distinct = await env.DB.prepare(
    "SELECT count FROM rate_limits WHERE ip_hash = ? AND day = ?").bind("pcl:" + ipHash, day).first<{ count: number }>();
  if ((distinct?.count ?? 0) >= ANON_PARCEL_LIMIT) return false;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO rate_limits (ip_hash, day, count) VALUES (?1, ?2, 1)
      ON CONFLICT (ip_hash, day) DO UPDATE SET count = count + 1`).bind("pcl:" + ipHash, day),
    env.DB.prepare("INSERT OR IGNORE INTO rate_limits (ip_hash, day, count) VALUES (?, ?, 1)").bind(seenKey, day),
  ]);
  return true;
}

/** Tileset files served from the onesense-geo bucket under tiles/. A
 * versioned name (parcels_v3.pmtiles) lets a new tileset be uploaded ahead of
 * time and switched on atomically by the deploy that references it. */
const TILESET_RE = /^(parcels|brw|buildings|grid|siting|landuse_by|generation|bplan)(_v\d+)?\.pmtiles$/;

const TILE_CACHE = "public, max-age=300";

/**
 * Edge cache for tile ranges. A cold R2 range read costs ~0.6-1.5 s and a
 * map load chains several (header -> directory -> tiles, per tileset), so
 * ranges are kept in the Cloudflare cache. Two constraints shape this:
 * the Cache API refuses 206 responses (ranges are stored as 200 and the 206
 * is rebuilt), and keys must include the object's etag so a re-uploaded
 * tileset never mixes old and new bytes.
 */
const EDGE_TTL_S = 86_400;
const META_TTL_MS = 60_000;
const MAX_CACHED_RANGE = 8 * 1024 * 1024;
const tileMeta = new Map<string, { etag: string; size: number; at: number }>();

/** Test hook: forget remembered tileset versions. */
export function _resetTileMetaCache(): void {
  tileMeta.clear();
}

async function currentMeta(env: Env, key: string, refresh = false) {
  const hit = tileMeta.get(key);
  if (hit && !refresh && Date.now() - hit.at < META_TTL_MS) return hit;
  const head = await env.GEO.head(key);
  if (!head) {
    tileMeta.delete(key);
    return null;
  }
  const meta = { etag: head.etag, size: head.size, at: Date.now() };
  tileMeta.set(key, meta);
  return meta;
}

function rangeResponse(
  body: BodyInit | null,
  offset: number,
  length: number,
  size: number,
  etag: string,
  cacheState: "hit" | "miss" | "bypass",
): Response {
  return new Response(body, {
    status: 206,
    headers: {
      "content-type": "application/octet-stream",
      "content-range": `bytes ${offset}-${offset + length - 1}/${size}`,
      "content-length": String(length),
      "accept-ranges": "bytes",
      "cache-control": TILE_CACHE,
      etag: `"${etag}"`,
      "x-tile-cache": cacheState,
    },
  });
}

export async function handleTileRequest(
  request: Request,
  env: Env,
  name: string,
  ctx?: ExecutionContext,
): Promise<Response> {
  if (!TILESET_RE.test(name)) {
    return Response.json({ error: "not_found" }, { status: 404 });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", { status: 405 });
  }
  const key = `tiles/${name}`;

  const rangeHeader = request.headers.get("range");
  if (!rangeHeader) {
    const obj = await env.GEO.get(key);
    if (!obj) return Response.json({ error: "not_found" }, { status: 404 });
    return new Response(request.method === "HEAD" ? null : obj.body, {
      headers: {
        "content-type": "application/octet-stream",
        "content-length": String(obj.size),
        "accept-ranges": "bytes",
        "cache-control": TILE_CACHE,
        etag: obj.httpEtag,
      },
    });
  }

  // The pmtiles client always sends a single absolute range: bytes=start-end.
  const m = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader.trim());
  if (!m) {
    return new Response("Unsupported Range", { status: 416 });
  }
  const offset = Number(m[1]);
  const end = m[2] === "" ? null : Number(m[2]);

  // Cached path: bounded ranges (all the pmtiles client sends) of sane size.
  if (request.method === "GET" && end !== null && end >= offset &&
      end - offset + 1 <= MAX_CACHED_RANGE) {
    const cached = await cachedRange(env, key, offset, end, ctx);
    if (cached) return cached;
  }

  let obj: R2ObjectBody | null = null;
  try {
    obj = await env.GEO.get(
      key,
      end === null
        ? { range: { offset } }
        : { range: { offset, length: end - offset + 1 } },
    );
  } catch {
    // R2 throws on a range that starts beyond the object.
    return new Response("Range not satisfiable", { status: 416 });
  }
  if (!obj) return Response.json({ error: "not_found" }, { status: 404 });

  const size = obj.size; // full object size
  const available = size - offset;
  const length =
    end === null ? available : Math.min(end - offset + 1, available);
  if (length <= 0) {
    return new Response("Range not satisfiable", { status: 416 });
  }

  return rangeResponse(request.method === "HEAD" ? null : obj.body, offset, length,
    size, obj.etag, "bypass");
}

/** Serves one range from the edge cache, filling it from R2 on a miss.
 * Returns null when the caller should fall back to a plain R2 read
 * (out-of-range request, object gone). */
async function cachedRange(
  env: Env,
  key: string,
  offset: number,
  end: number,
  ctx?: ExecutionContext,
): Promise<Response | null> {
  const cache = (caches as unknown as { default: Cache }).default;
  for (let attempt = 0; attempt < 2; attempt++) {
    const meta = await currentMeta(env, key, attempt > 0);
    if (!meta || offset >= meta.size) return null;
    const length = Math.min(end, meta.size - 1) - offset + 1;
    const cacheKey = new Request(
      `https://tile-cache.1sensedata.internal/${encodeURIComponent(key)}/${meta.etag}/${offset}-${offset + length - 1}`,
    );

    const hit = await cache.match(cacheKey);
    if (hit) return rangeResponse(hit.body, offset, length, meta.size, meta.etag, "hit");

    // etagMatches guards against the object being replaced between head()
    // and get(): on a mismatch R2 returns metadata without a body.
    const obj = await env.GEO.get(key, {
      range: { offset, length },
      onlyIf: { etagMatches: meta.etag },
    });
    if (!obj) return null;
    if (!("body" in obj)) continue; // replaced meanwhile: refresh version, retry
    const bytes = await (obj as R2ObjectBody).arrayBuffer();
    const store = cache.put(cacheKey, new Response(bytes, {
      headers: {
        "content-type": "application/octet-stream",
        "cache-control": `public, max-age=${EDGE_TTL_S}`,
      },
    }));
    if (ctx) ctx.waitUntil(store);
    else await store;
    return rangeResponse(bytes, offset, length, meta.size, meta.etag, "miss");
  }
  return null;
}

interface PanelParcelRow extends SitingRow {
  id: string;
  land: string;
  area_m2: number | null;
  municipality: string | null;
  kreis: string | null;
  gemarkung_name: string | null;
  gemarkung_nr: string;
  flur: string;
  zaehler: string;
  nenner: string | null;
  centroid_lat: number | null;
  centroid_lng: number | null;
  minx: number | null;
  miny: number | null;
  maxx: number | null;
  maxy: number | null;
}

export async function handleParcelApi(
  request: Request,
  env: Env,
): Promise<Response> {
  if (request.method !== "GET") {
    return new Response("Method not allowed", { status: 405 });
  }
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "";

  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const ipHash = await sha256Hex(ip);
  const rl = await checkAndCountRateLimit(env, ipHash, new Date(), {
    keyPrefix: "map:",
    limit: MAP_API_DAILY_LIMIT,
  });
  if (!rl.allowed) {
    return Response.json(
      {
        ok: false,
        error: {
          code: "rate_limited",
          message: `Daily map limit reached (${rl.limit} lookups). Resets at ${rl.resetAt}.`,
        },
      },
      { status: 429 },
    );
  }

  const parsed = parseParcelId(id);
  if (!parsed) {
    return Response.json(
      {
        ok: false,
        error: { code: "invalid_arguments", message: "Invalid parcel id." },
      },
      { status: 400 },
    );
  }

  // Visitors of the map page without an account open a few parcels, then
  // sign in (free). Not for the in-chat map (other origin), which the
  // connector's own limits cover.
  if (request.headers.get("sec-fetch-site") === "same-origin" && authConfigured(env) &&
      !(await userIdFrom(request, env)) &&
      !(await allowAnonParcel(env, ipHash, parsed.normalized))) {
    return Response.json({ ok: false, error: { code: "parcel_limit",
      message: `Mit einem kostenlosen Konto öffnen Sie weitere Flurstücke (ohne Konto ${ANON_PARCEL_LIMIT} pro Tag).` } },
      { status: 401, headers: { "cache-control": "private, no-store" } });
  }

  const db = dbForLand(env, parsed.land);
  if (!db) {
    return Response.json(
      {
        ok: false,
        error: { code: "no_data", message: "No parcel data for this Land." },
      },
      { status: 404 },
    );
  }
  const row = await db.prepare(`${SITING_JOIN} WHERE p.id = ?`)
    .bind(parsed.normalized)
    .first<PanelParcelRow>();
  if (!row) {
    return Response.json(
      {
        ok: false,
        error: { code: "no_data", message: "Parcel not in the ingested data." },
      },
      { status: 404 },
    );
  }
  await fillGemarkungNames(env, [row]);

  // Bodenrichtwert via the existing tool logic (bbox candidates from D1,
  // exact point-in-polygon against the zone geometry in R2).
  const ctx: ToolContext = { env, ip, country: "unknown" };
  let brwZones: unknown = null;
  // True when the parcel's Land publishes no open Bodenrichtwerte (or none
  // are loaded), so the panel can say so instead of silently omitting them.
  let brwUnavailable = false;
  try {
    const envlp = await getBodenrichtwert(ctx, { parcel_id: parsed.normalized });
    if (envlp.ok && envlp.data) {
      brwZones = (envlp.data as { zones?: unknown }).zones ?? null;
    } else if (envlp.ok && envlp.data === null) {
      brwUnavailable = true;
    }
  } catch {
    brwZones = null; // panel degrades to parcel facts only
  }

  // Zoning (Bauleitplan) at the parcel's centroid. Degrades to null on any
  // failure — the panel then shows nothing rather than something invented.
  let zoning: (ZoningResult & { note: string }) | null = null;
  if (row.centroid_lat !== null && row.centroid_lng !== null) {
    try {
      const z = await zoningAtPoint(env, { lat: row.centroid_lat, lng: row.centroid_lng });
      zoning = { ...z, note: zoningNoteForLand(row.land) };
    } catch {
      zoning = null;
    }
  }

  return Response.json(
    {
      ok: true,
      parcel: {
        id: row.id,
        area_m2: row.area_m2,
        municipality: row.municipality,
        kreis: row.kreis,
        gemarkung: row.gemarkung_name ?? row.gemarkung_nr,
        flur: row.flur,
        zaehler: row.zaehler,
        nenner: row.nenner,
        asset_class: (row as { use_class?: string | null }).use_class ?? null,
        est_land_value_eur: (row as { est_land_value_eur?: number | null }).est_land_value_eur ?? null,
        bldg_count: (row as { bldg_count?: number | null }).bldg_count ?? null,
        bldg_floor_area_m2: (row as { bldg_floor_area_m2?: number | null }).bldg_floor_area_m2 ?? null,
        centroid:
          row.centroid_lat !== null && row.centroid_lng !== null
            ? { lat: row.centroid_lat, lng: row.centroid_lng }
            : null,
        bbox: row.minx !== null && row.miny !== null && row.maxx !== null && row.maxy !== null
          ? [row.minx, row.miny, row.maxx, row.maxy]
          : null,
      },
      brw_zones: brwZones,
      brw_unavailable: brwUnavailable,
      zoning,
      siting: toSiting(row),
      tso: { likely: LIKELY_TSO[row.land] ?? null, links: TSO_LINKS },
    },
    { headers: { "cache-control": "public, max-age=86400" } },
  );
}


const CLASS_CODES: Record<string, string> = {
  w: "residential", m: "mixed", g: "commercial", s: "special",
  p: "public", a: "agricultural", f: "forest", x: "other",
};

/** /map/api/search — the map's server-side filter (siting filters live in
 * their own tables, not in the parcel tiles). Same daily quota as the panel. */
export async function handleSearchApi(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const url = new URL(request.url);
  const q = url.searchParams;
  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const rl = await checkAndCountRateLimit(env, await sha256Hex(ip), new Date(), {
    keyPrefix: "map:",
    limit: MAP_API_DAILY_LIMIT,
  });
  if (!rl.allowed) {
    return Response.json(
      { ok: false, error: { code: "rate_limited", message: `Daily map limit reached (${rl.limit}). Resets at ${rl.resetAt}.` } },
      { status: 429 },
    );
  }
  const num = (k: string) => {
    const v = q.get(k);
    return v === null || v === "" || Number.isNaN(Number(v)) ? undefined : Number(v);
  };
  const bbox = (q.get("bbox") ?? "").split(",").map(Number);
  // Radius mode (search bar: postcode / place + Umkreis) replaces the viewport bbox.
  const center = (q.get("center") ?? "").split(",").map(Number);
  const hasCenter = center.length === 2 && center.every(Number.isFinite);
  const args: SearchParcelsArgs = {
    bbox: !hasCenter && bbox.length === 4 && bbox.every(Number.isFinite) ? bbox : undefined,
    center: hasCenter ? center : undefined,
    radius_km: hasCenter ? num("radius_km") : undefined,
    asset_class: (q.get("cls") ?? "").split(",").map((c) => CLASS_CODES[c]).filter(Boolean),
    min_m2: num("min_m2"),
    max_m2: num("max_m2"),
    min_brw_eur_m2: num("min_brw"),
    max_brw_eur_m2: num("max_brw"),
    min_land_value_eur: num("min_value"),
    max_land_value_eur: num("max_value"),
    has_building: q.get("bldg") === "1" ? true : q.get("bldg") === "0" ? false : undefined,
    max_substation_km: num("sub_km"),
    min_substation_kv: num("sub_kv"),
    exclude: (q.get("exclude") ?? "").split(",").filter(Boolean),
    sort: (q.get("sort") as SortKey) ?? "area_desc",
    limit: 100,
  };
  const ctx: ToolContext = { env, ip, country: "unknown" };
  const res = await searchParcels(ctx, args);
  if (!res.ok) return Response.json(res, { status: 400 });
  const parcels = (res.data as { parcels: Record<string, unknown>[] }).parcels.map((p) => ({
    id: p.id,
    size_m2: p.size_m2,
    municipality: p.municipality,
    asset_class: p.asset_class,
    brw_eur_m2: p.brw_eur_m2,
    est_land_value_eur: p.est_land_value_eur,
    substation_km: (p.siting as { substations?: { nearest_km: Record<string, number | null> } } | null)
      ?.substations?.nearest_km ?? null,
    distance_km: p.distance_km ?? null,
  }));
  return Response.json(
    { ok: true, count: parcels.length, parcels, note: res.coverage_note },
    { headers: { "cache-control": "private, max-age=300" } },
  );
}

const PLACES_VERSION = "5";

/** GET /map/api/places?q= — search-bar suggestions: parcel ids and our
 * Gemeinde/Gemarkung index. Same answer for everyone, so edge-cached for a
 * day and not counted against the per-IP map limit. */
/**
 * GET /map/api/streetview?lat=&lng= — nearest open street-level photo
 * (src/lib/street-imagery.ts). Looked up server-side so the viewer's address
 * is not sent to the image catalogues; the photo itself loads from the
 * publisher. Edge-cached a day per ~1 m cell (the view is turned towards that point).
 */
const STREETVIEW_VERSION = "10";
export async function handleStreetViewApi(
  request: Request,
  env: Env,
  ctx?: ExecutionContext,
): Promise<Response> {
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const url = new URL(request.url);
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 47 || lat > 55.2 || lng < 5.5 || lng > 15.3) {
    return Response.json({ ok: false, error: "lat/lng in Germany required" }, { status: 400 });
  }
  const token = (env as unknown as { MAPILLARY_TOKEN?: string }).MAPILLARY_TOKEN;
  const cell = `${lat.toFixed(5)},${lng.toFixed(5)}`;  // ~1 m: the bearing needs it
  const cacheKey = new Request(
    `${url.origin}/map/api/streetview?v=${STREETVIEW_VERSION}${token ? "m" : ""}&at=${cell}`,
  );
  const cache = (globalThis as unknown as { caches?: { default: Cache } }).caches?.default;
  const hit = cache ? await cache.match(cacheKey) : undefined;
  if (hit) return hit;
  const [la, ln] = cell.split(",").map(Number);
  const { image, checked, errors, found } = await nearestStreetImage(la, ln, { mapillaryToken: token });
  // A failed catalogue is not "no imagery": cache such answers only briefly.
  const res = Response.json(
    { ok: true, image, checked, errors, found },
    { headers: { "cache-control": errors.length ? "public, max-age=300" : "public, max-age=86400" } },
  );
  if (cache && ctx) ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

/**
 * GET /map/api/streetview/pic?col=&id=&lat=&lng= — one Panoramax picture and
 * its previous/next picture in the sequence, for walking along the street in
 * the map's own viewer. lat/lng is the parcel or building the view faces.
 */
export async function handleStreetPicApi(
  request: Request,
  _env: Env,
  ctx?: ExecutionContext,
): Promise<Response> {
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const url = new URL(request.url);
  const col = url.searchParams.get("col") ?? "";
  const id = url.searchParams.get("id") ?? "";
  const lat = Number(url.searchParams.get("lat"));
  const lng = Number(url.searchParams.get("lng"));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < 47 || lat > 55.2 || lng < 5.5 || lng > 15.3) {
    return Response.json({ ok: false, error: "lat/lng in Germany required" }, { status: 400 });
  }
  const cacheKey = new Request(
    `${url.origin}/map/api/streetview/pic?v=${STREETVIEW_VERSION}&col=${encodeURIComponent(col)}` +
      `&id=${encodeURIComponent(id)}&at=${lat.toFixed(5)},${lng.toFixed(5)}`,
  );
  const cache = (globalThis as unknown as { caches?: { default: Cache } }).caches?.default;
  const hit = cache ? await cache.match(cacheKey) : undefined;
  if (hit) return hit;
  let pic;
  try {
    pic = await fetchPanoramaxPicture(col, id, Number(lat.toFixed(5)), Number(lng.toFixed(5)));
  } catch {
    return Response.json({ ok: false, error: "catalogue unavailable" }, { status: 503 });
  }
  if (!pic) return Response.json({ ok: false, error: "picture not available" }, { status: 404 });
  const res = Response.json({ ok: true, ...pic }, { headers: { "cache-control": "public, max-age=86400" } });
  if (cache && ctx) ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

/** GET /map/api/results?s=<id> — a stored search result set for the map. */
export async function handleResultsApi(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const id = new URL(request.url).searchParams.get("s") ?? "";
  let set;
  try {
    set = await loadResultSet(env.DB, id);
  } catch {
    return Response.json({ ok: false, error: "unavailable" }, { status: 503 });
  }
  if (!set) {
    return Response.json({ ok: false, error: "Dieses Suchergebnis gibt es nicht oder es ist abgelaufen." }, { status: 404 });
  }
  // A set never changes once written; it only expires.
  return Response.json({ ok: true, ...set }, { headers: { "cache-control": "public, max-age=3600" } });
}

export async function handlePlacesApi(
  request: Request,
  env: Env,
  ctx?: ExecutionContext,
): Promise<Response> {
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405 });
  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  // Bump PLACES_VERSION after reloading the places table so the edge cache
  // does not serve yesterday's answers.
  const cacheKey = new Request(
    `${url.origin}/map/api/places?v=${PLACES_VERSION}&q=${encodeURIComponent(q.toLowerCase())}`,
  );
  const cache = (globalThis as unknown as { caches?: { default: Cache } }).caches?.default;
  const hit = cache ? await cache.match(cacheKey) : undefined;
  if (hit) return hit;
  let results;
  try {
    results = await searchPlaces(env, q);
  } catch {
    return Response.json({ ok: false, results: [] }, { status: 503 });
  }
  const res = Response.json(
    { ok: true, results },
    { headers: { "cache-control": "public, max-age=86400" } },
  );
  if (cache && ctx) ctx.waitUntil(cache.put(cacheKey, res.clone()));
  return res;
}

/** Chat search: anonymous trial per IP and day, and a global daily cap that bounds inference cost. */
export const ASK_ANON_DAILY_LIMIT = 5;
export const ASK_GLOBAL_DAILY_LIMIT = 3000;
export const ASK_USER_DAILY_LIMIT = 30;
export const ASK_PAID_DAILY_LIMIT = 200;

/**
 * POST /map/api/ask {q, bbox?} — one search sentence → a stored result set.
 * Claude (src/lib/ask.ts) only fills search fields; the answer is the map.
 * The sentence itself is not stored or logged.
 */
export async function handleAskApi(request: Request, env: Env): Promise<Response> {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const fail = (status: number, code: string, message: string) =>
    Response.json({ ok: false, error: { code, message } }, { status });
  // Same-origin only: the public map API sends a wildcard CORS header, so a
  // JSON body (forces a preflight, which only allows GET) plus an Origin check
  // keep other sites from spending the inference budget.
  const origin = request.headers.get("origin");
  if (origin && new URL(request.url).origin !== origin) return fail(403, "forbidden", "Nicht erlaubt.");
  if (!(request.headers.get("content-type") ?? "").includes("application/json")) {
    return fail(415, "bad_request", "JSON erwartet.");
  }
  const apiKey = (env as unknown as { ANTHROPIC_API_KEY?: string }).ANTHROPIC_API_KEY;
  if (!apiKey) return fail(503, "not_configured", "Die Suche per Text ist noch nicht eingerichtet.");
  let body: { q?: unknown; bbox?: unknown };
  try {
    body = await request.json();
  } catch {
    return fail(400, "bad_request", "Ungültige Anfrage.");
  }
  const q = typeof body.q === "string" ? body.q.trim() : "";
  if (q.length < 3) return fail(400, "bad_request", "Bitte eine Suche eingeben, z. B. „Parkplätze ab 3 ha in Köln“.");
  if (q.length > ASK_MAX_CHARS) return fail(400, "bad_request", `Bitte kürzer fassen (höchstens ${ASK_MAX_CHARS} Zeichen).`);
  const bbox = Array.isArray(body.bbox) && body.bbox.length === 4 && body.bbox.every((v) => typeof v === "number" && Number.isFinite(v))
    ? (body.bbox as number[]) : null;

  const ip = request.headers.get("cf-connecting-ip") ?? "unknown";
  const now = new Date();
  // Signed-in users get more searches per day (paid plan more still); anonymous a small trial.
  // Per-user/IP limit first, so refused requests never use up the shared budget;
  // paying users are not subject to the shared daily budget at all.
  const userId = await userIdFrom(request, env);
  const plan = userId ? await planFor(env, userId) : null;
  const rl = userId
    ? await checkAndCountRateLimit(env, userId, now, { keyPrefix: "askU:", limit: plan === "paid" ? ASK_PAID_DAILY_LIMIT : ASK_USER_DAILY_LIMIT })
    : await checkAndCountRateLimit(env, await sha256Hex(ip), now, { keyPrefix: "ask:", limit: ASK_ANON_DAILY_LIMIT });
  if (!rl.allowed) {
    return fail(429, "rate_limited", userId
      ? `Tageslimit für die Textsuche erreicht (${rl.limit}). Die Filter der Karte funktionieren weiter.`
      : `Tageslimit ohne Anmeldung erreicht (${rl.limit}). Mit kostenlosem Konto sind mehr Suchen möglich.`);
  }
  if (plan !== "paid") {
    const global = await checkAndCountRateLimit(env, "global", now, { keyPrefix: "ask:", limit: ASK_GLOBAL_DAILY_LIMIT });
    if (!global.allowed) return fail(429, "rate_limited", "Die Textsuche ist für heute ausgelastet. Die Filter der Karte funktionieren weiter.");
  }

  let parsed: Awaited<ReturnType<typeof parseAsk>>;
  try {
    parsed = await parseAsk(apiKey, q);
  } catch (e) {
    // Status and error type only (no request content): enough to tell a key,
    // model or schema problem from an outage.
    const detail = e instanceof Anthropic.APIError
      ? `${e.status ?? ""} ${String(e.message).slice(0, 160)}`
      : `${(e as Error)?.name ?? "error"}: ${String((e as Error)?.message ?? e).slice(0, 160)}`;
    console.error("ask: model call failed", detail);
    return Response.json({ ok: false, error: { code: "model_unavailable", message:
      "Die Suche konnte gerade nicht ausgewertet werden. Bitte gleich noch einmal versuchen.", detail } }, { status: 502 });
  }
  if (!parsed || "refusal" in parsed) return fail(422, "not_understood", "Diese Suche konnte nicht ausgewertet werden.");
  const p = parsed.params;
  const alerts: string[] = [];
  if (p.owner_request) {
    alerts.push("Eigentümer- und Firmendaten sind Teil des Early Access und hier nicht durchsuchbar.");
  }
  if (p.not_mapped.trim()) alerts.push(`Nicht berücksichtigt: ${p.not_mapped.trim()}`);
  if (!p.understood) {
    return Response.json({ ok: false, error: { code: "not_understood", message: "Das sieht nicht nach einer Flächensuche aus. Beispiel: „Gewerbeflächen ab 2 ha bei Bielefeld“." }, alerts });
  }

  const args = toSearchArgs(p, bbox);
  // "bei Köln, 10 km": our place index gives the centre for a radius search.
  if (p.city.trim() && p.radius_km > 0 && !p.postcode.trim()) {
    const hit = (await searchPlaces(env, p.city.trim()).catch(() => [])).find((h) => h.kind === "gemeinde" && h.bbox);
    if (hit?.bbox) {
      const [a, b, c, d] = hit.bbox;
      args.center = hit.center ?? [(a + c) / 2, (b + d) / 2];
      args.radius_km = Math.min(Math.max(p.radius_km, 0.5), 200);
      delete args.city;
      if (args.radius_km > 25) args.sort = "distance_asc";
    }
  }
  if (!args.city && !args.kreis && !args.postcode && !args.center && !args.bbox) {
    return Response.json({ ok: false, error: { code: "no_area", message: "Bitte einen Ort nennen oder die Karte auf das Gebiet zoomen." }, alerts });
  }
  const uses = [...p.actual_use];
  const minSite = p.min_site_m2 > 0 ? p.min_site_m2 : undefined;
  if (uses.length) args.actual_use = uses;
  if (minSite !== undefined) args.min_site_m2 = minSite;
  const ctx: ToolContext = { env, ip, country: request.headers.get("cf-ipcountry") ?? "unknown" };
  const opts = uses.length || minSite !== undefined
    ? actualUsePostFilter(env.GEO, uses, minSite, LAND_NAMES, "map:ask")
    : { source: "map:ask" };
  const res = await searchParcels(ctx, args, opts);
  if (!res.ok) return Response.json({ ...res, alerts }, { status: 400 });
  const data = res.data as { count: number; map_url: string | null };
  const setId = data.map_url ? new URL(data.map_url).searchParams.get("s") : null;
  return Response.json({
    ok: true,
    count: data.count,
    set_id: setId,
    warnings: res.warnings ?? [],
    alerts,
    remaining: Math.max(0, rl.limit - rl.count),
  });
}
