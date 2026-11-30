/**
 * Result sets: the hand-off from a chat search to the map.
 *
 * search_parcels stores a snapshot of its criteria and matches under an
 * unguessable short id and returns https://1sensedata.com/map?s=<id>; the map
 * loads the set from GET /map/api/results?s=<id>, highlights the parcels and
 * lists them. A snapshot (not a re-run) keeps a shared link stable. Rows carry
 * open parcel facts only, never owner data.
 */

import { ACTUAL_USE_DE, type ActualUse } from "./actual-use.js";

export const MAP_BASE = "https://1sensedata.com/map";
/** Shared links stay valid this long. */
export const RESULT_SET_TTL_DAYS = 90;
export const RESULT_SET_ID = /^[0-9A-Za-z]{10}$/;

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** 10 base62 characters (~59 bits) from the Workers CSPRNG. */
export function newResultSetId(): string {
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  // 248 = 4 × 62: reject the tail so every character is equally likely.
  let out = "";
  while (out.length < 10) {
    for (const b of bytes) {
      if (out.length < 10 && b < 248) out += ALPHABET[b % 62];
    }
    crypto.getRandomValues(bytes);
  }
  return out;
}

export function resultSetUrl(id: string): string {
  return `${MAP_BASE}?s=${id}`;
}

/** Deep link that opens one parcel's panel on the map. */
export function parcelMapUrl(id: string, lat: number, lng: number): string {
  return `${MAP_BASE}?p=${encodeURIComponent(id)}#18/${lat.toFixed(5)}/${lng.toFixed(5)}`;
}

/** One listed parcel: what the map's result list shows. */
export interface ResultRow {
  id: string;
  lat: number | null;
  lng: number | null;
  size_m2: number | null;
  municipality: string | null;
  gemarkung: string | null;
  flur: string | null;
  asset_class: string | null;
  brw_eur_m2: number | null;
  est_land_value_eur: number | null;
  bldg_count: number | null;
  floor_area_m2: number | null;
  /** km to the nearest substation >= 110 kV (siting parcels only). */
  sub110_km: number | null;
  distance_km: number | null;
}

export interface StoredResultSet {
  id: string;
  created_at: number;
  expires_at: number;
  source: string;
  criteria: Record<string, unknown>;
  summary: string;
  coverage_note: string | null;
  rows: ResultRow[];
}

const ASSET_DE: Record<string, string> = {
  residential: "Wohnen", mixed: "Gemischt", commercial: "Gewerbe", special: "Sondergebiet",
  public: "Gemeinbedarf", agricultural: "Landwirtschaft", forest: "Wald", other: "Sonstige",
};

function fmt(n: number): string {
  return n.toLocaleString("de-DE", { maximumFractionDigits: 1 });
}

/** Short German line for the map header, built from the search arguments. */
export function describeCriteria(a: Record<string, unknown>): string {
  const parts: string[] = [];
  const num = (k: string) => (typeof a[k] === "number" ? (a[k] as number) : null);
  if (typeof a.postcode === "string") parts.push(`PLZ ${a.postcode}${num("radius_km") ? ` + ${fmt(num("radius_km")!)} km` : ""}`);
  else if (Array.isArray(a.center)) parts.push(`Umkreis ${fmt(num("radius_km") ?? 5)} km`);
  if (typeof a.city === "string") parts.push(a.city);
  if (typeof a.kreis === "string") parts.push(a.kreis);
  if (Array.isArray(a.bbox) && !a.city && !a.kreis) parts.push("Kartenausschnitt");
  const range = (lo: number | null, hi: number | null, unit: string, scale = 1) =>
    lo !== null && hi !== null ? `${fmt(lo / scale)}–${fmt(hi / scale)} ${unit}`
      : lo !== null ? `ab ${fmt(lo / scale)} ${unit}` : hi !== null ? `bis ${fmt(hi / scale)} ${unit}` : null;
  const size = num("min_m2") !== null && num("min_m2")! >= 10000 || num("max_m2") !== null && num("max_m2")! >= 10000
    ? range(num("min_m2"), num("max_m2"), "ha", 10000) : range(num("min_m2"), num("max_m2"), "m²");
  if (size) parts.push(size);
  if (Array.isArray(a.asset_class) && a.asset_class.length) {
    parts.push((a.asset_class as string[]).map((c) => ASSET_DE[c] ?? c).join("/"));
  }
  if (Array.isArray(a.actual_use) && a.actual_use.length) {
    parts.push((a.actual_use as string[]).map((u) => ACTUAL_USE_DE[u as ActualUse] ?? u).join("/"));
  }
  if (num("min_site_m2") !== null) parts.push(`zusammenhängend ab ${fmt(num("min_site_m2")! / 10000)} ha`);
  const brw = range(num("min_brw_eur_m2"), num("max_brw_eur_m2"), "€/m² BRW");
  if (brw) parts.push(brw);
  const val = range(num("min_land_value_eur"), num("max_land_value_eur"), "Mio. € Bodenwert", 1e6);
  if (val) parts.push(val);
  const fa = range(num("min_floor_area_m2"), num("max_floor_area_m2"), "m² Geschossfläche");
  if (fa) parts.push(fa);
  if (a.has_building === true) parts.push("bebaut");
  if (a.has_building === false) parts.push("unbebaut");
  if (num("max_substation_km") !== null) {
    parts.push(`≤ ${fmt(num("max_substation_km")!)} km zum Umspannwerk${num("min_substation_kv") ? ` ≥ ${num("min_substation_kv")} kV` : ""}`);
  }
  if (Array.isArray(a.exclude) && a.exclude.length) parts.push(`ohne ${(a.exclude as string[]).join(", ")}`);
  if (typeof a.zoning === "string") parts.push(`Planung: ${a.zoning}`);
  return parts.join(" · ") || "Suche";
}

export async function storeResultSet(
  db: D1Database,
  set: { source: string; criteria: Record<string, unknown>; coverage_note: string | null; rows: ResultRow[] },
  now = Date.now(),
): Promise<string> {
  const id = newResultSetId();
  const created = Math.floor(now / 1000);
  const expires = created + RESULT_SET_TTL_DAYS * 86400;
  await db
    .prepare(
      "INSERT INTO result_sets (id, created_at, expires_at, source, criteria, summary, coverage_note, rows) " +
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(id, created, expires, set.source, JSON.stringify(set.criteria), describeCriteria(set.criteria),
          set.coverage_note, JSON.stringify(set.rows))
    .run();
  // Expired sets are deleted by the daily retention job (lib/retention.ts).
  return id;
}

export async function loadResultSet(db: D1Database, id: string, now = Date.now()): Promise<StoredResultSet | null> {
  if (!RESULT_SET_ID.test(id)) return null;
  const row = await db
    .prepare("SELECT * FROM result_sets WHERE id = ? AND expires_at >= ?")
    .bind(id, Math.floor(now / 1000))
    .first<Record<string, unknown>>();
  if (!row) return null;
  return {
    id: row.id as string,
    created_at: row.created_at as number,
    expires_at: row.expires_at as number,
    source: row.source as string,
    criteria: JSON.parse(row.criteria as string),
    summary: row.summary as string,
    coverage_note: (row.coverage_note as string | null) ?? null,
    rows: JSON.parse(row.rows as string),
  };
}
