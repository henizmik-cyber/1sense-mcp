/** Search-bar lookups for the map: Flurstückskennzeichen and our own place
 * index (Gemeinden from VG250, Gemarkungen from the parcel index; table
 * `places`, built by scripts/ingest/build_places.py). Free addresses are
 * geocoded in the browser (Photon, OpenStreetMap) and never reach here. */
import { parseParcelId } from "./parcel-id.js";
import { dbForLand } from "./shards.js";

export interface PlaceHit {
  kind: "parcel" | "gemeinde" | "gemarkung" | "plz";
  label: string;
  context: string;
  /** [minLng, minLat, maxLng, maxLat] for areas; parcels use center. */
  bbox?: [number, number, number, number];
  center?: [number, number];
  id?: string;
}

const FOLD: Record<string, string> = { ä: "ae", ö: "oe", ü: "ue", ß: "ss", "-": " " };

/** Same folding as build_places.fold: lowercase, umlauts spelled out,
 * hyphens as spaces, whitespace collapsed. */
export function foldPlace(s: string): string {
  return s
    .toLowerCase()
    .replace(/[äöüß-]/g, (c) => FOLD[c])
    .split(/\s+/)
    .filter(Boolean)
    .join(" ");
}

const LIMIT = 8;

/** A typed value is treated as a parcel id when it is mostly digits. */
function looksLikeParcelId(q: string): boolean {
  return (q.match(/\d/g) ?? []).length >= 10 && !/[a-zäöüß]{3,}/i.test(q);
}

async function parcelHits(env: Env, q: string): Promise<PlaceHit[]> {
  const parsed = parseParcelId(q);
  if (!parsed) return [];
  const db = dbForLand(env, parsed.land);
  if (!db) return [];
  // Exact id, or — when no Nenner was typed — every Nenner of that Zähler.
  const base = parsed.normalized.split("/")[0];
  const { results } = await db
    .prepare(
      `SELECT id, municipality, gemarkung_name, centroid_lng, centroid_lat FROM parcels
       WHERE id = ?1 OR (?2 = 1 AND id > ?3 AND id < ?4) ORDER BY id LIMIT ${LIMIT}`,
    )
    .bind(parsed.normalized, parsed.nenner ? 0 : 1, base + "/", base + "/~")
    .all<{ id: string; municipality: string | null; gemarkung_name: string | null;
           centroid_lng: number; centroid_lat: number }>();
  return results.map((r) => ({
    kind: "parcel",
    label: r.id,
    context: [r.gemarkung_name, r.municipality].filter(Boolean).join(", "),
    center: [r.centroid_lng, r.centroid_lat],
    id: r.id,
  }));
}

async function placeHits(env: Env, q: string): Promise<PlaceHit[]> {
  const key = foldPlace(q);
  if (key.length < 2) return [];
  const { results } = await env.DB
    .prepare(
      `SELECT kind, name, context, minx, miny, maxx, maxy, cx, cy, MAX(search_key = ?1) AS exact
       FROM places WHERE search_key >= ?1 AND search_key < ?2
       GROUP BY kind, land, code
       ORDER BY kind = 'plz' DESC, kind = 'gemeinde' DESC, exact DESC, length(name), name LIMIT ${LIMIT}`,
    )
    .bind(key, key + "￿")
    .all<{ kind: "gemeinde" | "gemarkung" | "plz"; name: string; context: string;
           minx: number; miny: number; maxx: number; maxy: number; cx: number | null; cy: number | null }>();
  return results.map((r) => ({
    kind: r.kind,
    label: r.name,
    context: r.context,
    bbox: [r.minx, r.miny, r.maxx, r.maxy],
    ...(r.cx !== null && r.cy !== null ? { center: [r.cx, r.cy] as [number, number] } : {}),
  }));
}

export async function searchPlaces(env: Env, raw: string): Promise<PlaceHit[]> {
  const q = raw.trim().slice(0, 80);
  if (!q) return [];
  if (looksLikeParcelId(q)) return parcelHits(env, q);
  return placeHits(env, q);
}
