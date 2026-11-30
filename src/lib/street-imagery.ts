/**
 * Street-level photo near a parcel, for the map panel.
 *
 * Sources (openly licensed, privacy-processed by the publisher):
 *  - Panoramax (federated open street imagery; faces and number plates are
 *    blurred by the hosting instance). No key needed. German coverage is thin:
 *    mostly city centres. MapComplete uploads (point-of-interest close-ups)
 *    are skipped.
 *  - Mapillary (CC BY-SA 4.0, blurred by Mapillary). Best German coverage, but
 *    the Graph API needs a client token: only used when the Worker secret
 *    MAPILLARY_TOKEN is set (created by the owner, not by this code).
 *
 * KartaView was evaluated and left out: its API does not say per image
 * whether the served thumbnail is the blurred version.
 *
 * Attribution: the photo page link (author + licence live there) plus the
 * licence name. Author names are never put on our page — some are personal
 * names. CC BY(-SA) 4.0 §3(a)(2) allows attribution via a link to a resource
 * that carries the required information.
 */

export interface StreetImage {
  source: "Panoramax" | "Mapillary";
  thumb: string;
  page: string;
  taken: string | null;
  distance_m: number;
  license: string;
  license_url: string;
  /** "pano": 360° equirectangular (`pano` URL, centre column = `heading`). */
  kind: "pano" | "flat";
  pano: string | null;
  /** Camera heading of the image centre, degrees from north (null: unknown). */
  heading: number | null;
  /** Direction from the camera to the parcel/building, degrees from north. */
  bearing: number;
  /** Does the picture look at the target? 360° always; flat ones when the
   * target lies within their field of view; null when the heading is unknown. */
  facing: boolean | null;
  /** Panoramax picture reference, for stepping through its sequence in the
   * map's own viewer (GET /map/api/streetview/pic). */
  pic: { col: string; id: string } | null;
  /** Camera position. */
  lat: number;
  lng: number;
  /** Large image for the in-page viewer (equirectangular for "pano"). */
  view: string;
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A photo further than this from the point says little about the parcel. */
export const MAX_DISTANCE_M = 80;
/** Assumed horizontal field of view of a flat photo when not recorded. */
const DEFAULT_FOV = 60;

/** Bearing from point 1 to point 2 in degrees (0 = north, clockwise). */
export function bearingDeg(lat: number, lng: number, lat2: number, lng2: number): number {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180);
  const b = (Math.atan2((lng2 - lng) * kx, (lat2 - lat) * 110540) * 180) / Math.PI;
  return Math.round(((b % 360) + 360) % 360);
}

function angleDiff(a: number, b: number): number {
  const d = Math.abs(((a - b) % 360) + 360) % 360;
  return d > 180 ? 360 - d : d;
}

/** Shared geometry: distance, bearing camera -> target, facing. */
function orient(
  cam: [number, number], lat: number, lng: number, kind: "pano" | "flat", heading: number | null, fov: number | null,
): Pick<StreetImage, "distance_m" | "bearing" | "facing"> {
  const bearing = bearingDeg(cam[1], cam[0], lat, lng);
  const facing = kind === "pano" ? true
    : heading === null ? null
    : angleDiff(heading, bearing) <= (fov ?? DEFAULT_FOV) / 2 + 10;
  return { distance_m: Math.round(distanceM(lat, lng, cam[1], cam[0])), bearing, facing };
}
const TIMEOUT_MS = 4000;
const MAPILLARY_BOX_M = 400;
const MAPILLARY_TIMEOUT_MS = 8000;

const LICENSES: Record<string, string> = {
  "CC-BY-SA-4.0": "https://creativecommons.org/licenses/by-sa/4.0/deed.de",
  "CC-BY-4.0": "https://creativecommons.org/licenses/by/4.0/deed.de",
  "CC0-1.0": "https://creativecommons.org/publicdomain/zero/1.0/deed.de",
  "etalab-2.0": "https://www.etalab.gouv.fr/licence-ouverte-open-licence/",
};

export function distanceM(lat: number, lng: number, lat2: number, lng2: number): number {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180);
  return Math.hypot((lng2 - lng) * kx, (lat2 - lat) * 110540);
}

function bbox(lat: number, lng: number, m: number): [number, number, number, number] {
  const dLat = m / 110540;
  const dLng = m / (111320 * Math.cos((lat * Math.PI) / 180));
  return [lng - dLng, lat - dLat, lng + dLng, lat + dLat].map((v) => Math.round(v * 1e6) / 1e6) as [
    number, number, number, number,
  ];
}

async function getJson(url: string, init: RequestInit, fetchFn: typeof fetch, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchFn(url, { ...init, signal: ctl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    // Some Panoramax answers carry raw control characters inside strings.
    return JSON.parse((await r.text()).replace(/[\u0000-\u001f]+/g, " "));
  } finally {
    clearTimeout(t);
  }
}

interface PanoramaxFeature {
  id?: string;
  collection?: string;
  geometry?: { coordinates?: [number, number] };
  properties?: {
    datetime?: string; license?: string; "geovisio:status"?: string; "geovisio:producer"?: string;
    "view:azimuth"?: number | null; "pers:interior_orientation"?: { field_of_view?: number | null } | null;
  };
  assets?: { thumb?: { href?: string }; sd?: { href?: string } };
  links?: { rel?: string; href?: string; instance_name?: string; id?: string }[];
}

export function panoramaxCandidates(data: unknown, lat: number, lng: number): StreetImage[] {
  const feats = ((data as { features?: PanoramaxFeature[] } | null)?.features ?? []);
  const out: StreetImage[] = [];
  for (const f of feats) {
    const c = f.geometry?.coordinates;
    const p = f.properties ?? {};
    const img = f.assets?.thumb?.href ?? f.assets?.sd?.href;
    const license = p.license ?? "";
    if (!f.id || !c || !img || !LICENSES[license]) continue;
    if (p["geovisio:status"] && p["geovisio:status"] !== "ready") continue;
    const via = (f.links ?? []).find((l) => l.rel === "via");
    // MapComplete uploads are close-ups of shops, benches, signs — not a view
    // of the street, so they say nothing about a parcel.
    if (via?.instance_name === "mapcomplete" || p["geovisio:producer"] === "mapcomplete") continue;
    const instance = via?.href ?? "https://api.panoramax.xyz";
    const col = f.collection ??
      (f.links ?? []).find((l) => l.rel === "collection")?.href?.split("/").pop() ?? "";
    const fov = p["pers:interior_orientation"]?.field_of_view ?? null;
    const heading = typeof p["view:azimuth"] === "number" ? p["view:azimuth"] : null;
    const kind = fov === 360 && heading !== null && f.assets?.sd?.href ? "pano" : "flat";
    const o = orient(c, lat, lng, kind, heading, fov);
    // A 360° picture opens in the Panoramax viewer turned towards the target.
    const view = kind === "pano" ? `&xyz=${o.bearing.toFixed(2)}/0.00/30` : "";
    out.push({
      source: "Panoramax",
      thumb: img,
      page: `${instance.replace(/\/$/, "")}/?focus=pic&pic=${encodeURIComponent(f.id)}${view}`,
      taken: p.datetime ? p.datetime.slice(0, 10) : null,
      license,
      license_url: LICENSES[license],
      kind,
      pano: kind === "pano" ? f.assets!.sd!.href! : null,
      heading,
      ...o,
      pic: col && UUID.test(col) && UUID.test(f.id) ? { col, id: f.id } : null,
      lat: c[1],
      lng: c[0],
      view: f.assets?.sd?.href ?? img,
    });
  }
  return out;
}

interface MapillaryImage {
  id?: string;
  thumb_1024_url?: string;
  thumb_2048_url?: string;
  captured_at?: number;
  compass_angle?: number;
  camera_type?: string;
  geometry?: { coordinates?: [number, number] };
}

export function mapillaryCandidates(data: unknown, lat: number, lng: number): StreetImage[] {
  const imgs = ((data as { data?: MapillaryImage[] } | null)?.data ?? []);
  const out: StreetImage[] = [];
  for (const m of imgs) {
    const c = m.geometry?.coordinates;
    if (!m.id || !c || !m.thumb_1024_url) continue;
    const heading = typeof m.compass_angle === "number" ? m.compass_angle : null;
    const spherical = m.camera_type === "spherical" || m.camera_type === "equirectangular";
    const kind = spherical && heading !== null ? "pano" : "flat";
    out.push({
      source: "Mapillary",
      thumb: m.thumb_1024_url,
      page: `https://www.mapillary.com/app/?pKey=${encodeURIComponent(m.id)}&focus=photo`,
      taken: m.captured_at ? new Date(m.captured_at).toISOString().slice(0, 10) : null,
      license: "CC-BY-SA-4.0",
      license_url: LICENSES["CC-BY-SA-4.0"],
      kind,
      pano: kind === "pano" ? (m.thumb_2048_url ?? m.thumb_1024_url) : null,
      heading,
      ...orient(c, lat, lng, kind, heading, null),
      pic: null,
      lat: c[1],
      lng: c[0],
      view: m.thumb_2048_url ?? m.thumb_1024_url,
    });
  }
  return out;
}

/** Facing the target first (360° or target inside the frame), then unknown
 * heading, then looking elsewhere; within each, nearest, then newer. */
export function pickNearest(cands: StreetImage[]): StreetImage | null {
  const tier = (c: StreetImage) => (c.facing === true ? 0 : c.facing === null ? 1 : 2);
  const near = cands.filter((c) => c.distance_m <= MAX_DISTANCE_M);
  near.sort((a, b) => (tier(a) - tier(b)) || (a.distance_m - b.distance_m) ||
    ((b.taken ?? "") < (a.taken ?? "") ? -1 : 1));
  return near[0] ?? null;
}

export async function nearestStreetImage(
  lat: number,
  lng: number,
  opts: { mapillaryToken?: string },
  fetchFn: typeof fetch = fetch,
): Promise<{ image: StreetImage | null; checked: string[]; errors: string[]; found: Record<string, number> }> {
  const [minx, miny, maxx, maxy] = bbox(lat, lng, MAX_DISTANCE_M);
  // Mapillary's image search returns nothing for very small boxes; ask for a
  // wider one and keep only what is within MAX_DISTANCE_M.
  const [mx0, my0, mx1, my1] = bbox(lat, lng, MAPILLARY_BOX_M);
  const ua = { headers: { "user-agent": "1sense-map/1.0 (+https://1sensedata.com/map/quellen)" } };
  const jobs: Promise<StreetImage[]>[] = [];
  const checked: string[] = [];
  // Which catalogue failed and how (status / timeout) — never the request.
  const errors: string[] = [];
  const found: Record<string, number> = {};
  const failed = (src: string) => (e: unknown): StreetImage[] => {
    errors.push(`${src}: ${e instanceof Error ? (e.name === "AbortError" ? "timeout" : e.message) : "error"}`);
    return [];
  };
  if (opts.mapillaryToken) {
    checked.push("Mapillary");
    const fields = "id,thumb_1024_url,thumb_2048_url,captured_at,compass_angle,camera_type,geometry";
    const auth = { headers: { ...ua.headers, authorization: `OAuth ${opts.mapillaryToken}` } };
    const read = (tag: string) => (d: unknown): StreetImage[] => {
      found[`Mapillary_${tag}`] = ((d as { data?: unknown[] } | null)?.data ?? []).length;
      const err = (d as { error?: { message?: string; code?: number } } | null)?.error;
      if (err) errors.push(`Mapillary ${tag}: ${err.code ?? ""} ${String(err.message ?? "").slice(0, 120)}`);
      return mapillaryCandidates(d, lat, lng);
    };
    // Radius search (documented max 50 m) plus a box search for 50–80 m.
    jobs.push(
      getJson(`https://graph.mapillary.com/images?fields=${fields}&lat=${lat}&lng=${lng}&radius=50&limit=100`,
        auth, fetchFn, MAPILLARY_TIMEOUT_MS).then(read("radius"), failed("Mapillary radius")),
      getJson(`https://graph.mapillary.com/images?fields=${fields}&limit=500&bbox=${mx0},${my0},${mx1},${my1}`,
        auth, fetchFn, MAPILLARY_TIMEOUT_MS).then(read("bbox"), failed("Mapillary bbox")),
    );
  }
  checked.push("Panoramax");
  jobs.push(
    getJson(`https://api.panoramax.xyz/api/search?bbox=${minx},${miny},${maxx},${maxy}&limit=100`, ua, fetchFn)
      .then((d) => panoramaxCandidates(d, lat, lng), failed("Panoramax")),
  );
  const all = (await Promise.all(jobs)).flat();
  for (const c of all) found[c.source] = (found[c.source] ?? 0) + 1;
  return { image: pickNearest(all), checked, errors, found };
}

export interface SequencePicture {
  image: StreetImage;
  prev: string | null;
  next: string | null;
}

/** One Panoramax picture with its sequence neighbours, for the in-page
 * viewer. `lat`/`lng` is the target the view should face. */
export function panoramaxPicture(data: unknown, lat: number, lng: number): SequencePicture | null {
  const [image] = panoramaxCandidates({ features: [data] }, lat, lng);
  if (!image) return null;
  const links = (data as PanoramaxFeature).links ?? [];
  const nb = (rel: string) => {
    const id = links.find((l) => l.rel === rel)?.id;
    return id && UUID.test(id) ? id : null;
  };
  return { image, prev: nb("prev"), next: nb("next") };
}

export async function fetchPanoramaxPicture(
  col: string, id: string, lat: number, lng: number, fetchFn: typeof fetch = fetch,
): Promise<SequencePicture | null> {
  if (!UUID.test(col) || !UUID.test(id)) return null;
  const d = await getJson(`https://api.panoramax.xyz/api/collections/${col}/items/${id}`,
    { headers: { "user-agent": "1sense-map/1.0 (+https://1sensedata.com/map/quellen)" } }, fetchFn);
  return panoramaxPicture(d, lat, lng);
}
