import type { SearchOptions } from "../tools/parcels.js";
import type { SearchWarning } from "./search-warnings.js";

/**
 * Actual use: the land use recorded in the cadastre (ALKIS tatsächliche
 * Nutzung), per parcel the dominant use by area. Not zoning, and no statement
 * about what may be built. Taxonomy kept in sync with
 * scripts/ingest/derive_actual_use.py.
 */

/**
 * How search_parcels filters by actual use:
 *   "off" – parameters hidden (lookup data not published yet)
 *   "r2"  – free: candidates post-filtered through the R2 lookup files below
 *   "d1"  – the D1 columns of migration 0010 / shard 0004 are loaded (SQL filter)
 * The map filters on the same data from the parcel tiles in every mode.
 */
export const ACTUAL_USE_SEARCH = "r2" as "off" | "r2" | "d1";
/** D1 columns loaded: filter in SQL. */
export const ACTUAL_USE_LIVE = ACTUAL_USE_SEARCH === "d1";

export const ACTUAL_USES = [
  "residential", "mixed", "retail_services", "industrial", "commercial", "storage", "utility",
  "parking", "square", "public", "farmstead", "arable", "grassland", "agriculture", "garden",
  "leisure", "forest", "natural", "water", "road", "rail", "airport", "port", "cemetery",
  "extraction", "other",
] as const;
export type ActualUse = (typeof ACTUAL_USES)[number];

export const ACTUAL_USE_DE: Record<ActualUse, string> = {
  residential: "Wohnbaufläche", mixed: "Gemischte Nutzung", retail_services: "Handel und Dienstleistung",
  industrial: "Industrie und Gewerbe", commercial: "Industrie- und Gewerbefläche", storage: "Lager / Logistik",
  utility: "Ver- und Entsorgung", parking: "Parkplatz", square: "Platz", public: "Öffentliche Zwecke",
  farmstead: "Hofstelle", arable: "Ackerland", grassland: "Grünland", agriculture: "Landwirtschaft",
  garden: "Garten / Kleingarten", leisure: "Sport, Freizeit, Grünanlage", forest: "Wald / Gehölz",
  natural: "Heide, Moor, Unland", water: "Gewässer", road: "Straße / Weg", rail: "Bahnverkehr",
  airport: "Flugverkehr", port: "Hafen / Schiffsverkehr", cemetery: "Friedhof", extraction: "Abbau / Halde",
  other: "Sonstige",
};

/** Länder (2-digit prefixes) whose actual use is published (tiles + R2 lookup). */
export const ACTUAL_USE_LANDS: readonly string[] = ["01", "02", "03", "04", "05", "06", "07", "08", "10", "11", "12", "13", "14", "15", "16"];

/** Coverage line for search results: where actual use exists and where it is searchable. */
export function actualUseCoverageNote(landNames: Record<string, string>): string {
  const names = ACTUAL_USE_LANDS.map((l) => landNames[l] ?? l).join(", ");
  if (ACTUAL_USE_SEARCH === "off" || !ACTUAL_USE_LANDS.length) {
    return "asset_class is the Bodenrichtwert zone's use, not the parcel's actual use. Actual use per cadastre (ALKIS) is being added Land by Land and is not searchable yet.";
  }
  return `asset_class is the Bodenrichtwert zone's use; for the parcel's actual use per cadastre use actual_use (available for: ${names}).`;
}

export interface ActualUseFacts {
  use: string;
  share_pct: number | null;
  second_use: string | null;
  parking_m2: number | null;
  /** Touching parcels with the same use family. Adjacent parcels usually have different owners. */
  site: { id: string; parcels: number; area_m2: number } | null;
}

export function actualUseFacts(row: {
  actual_use?: string | null; actual_use_pct?: number | null; actual_use2?: string | null;
  parking_m2?: number | null; site_id?: string | null; site_parcels?: number | null; site_area_m2?: number | null;
}): ActualUseFacts | undefined {
  if (!row.actual_use) return undefined;
  return {
    use: row.actual_use,
    share_pct: row.actual_use_pct ?? null,
    second_use: row.actual_use2 ?? null,
    parking_m2: row.parking_m2 ?? null,
    site: row.site_id
      ? { id: row.site_id, parcels: row.site_parcels ?? 0, area_m2: row.site_area_m2 ?? 0 }
      : null,
  };
}

/** SQL condition for an actual-use filter; parking also matches a second use. */
export function actualUseCondition(uses: string[]): { sql: string; binds: string[] } {
  const ph = uses.map(() => "?").join(", ");
  const parking = uses.includes("parking");
  return {
    sql: parking ? `(actual_use IN (${ph}) OR actual_use2 = 'parking')` : `actual_use IN (${ph})`,
    binds: uses,
  };
}

/**
 * Until the D1 columns are loaded, searches filter by actual use through small
 * lookup files in R2, one per Gemarkung (first 6 characters of the parcel id):
 *   au/v1/<land+gemarkung>.json = { "<parcel id>": [au, a2, site_area_m2] }
 * (scripts/ingest/build_actual_use_r2.py). A missing file means the Land or
 * Gemarkung has no actual use yet: its parcels are dropped and reported.
 */
export const AU_R2_PREFIX = "au/v1/";

type AuEntry = [string, string, number];

export function matchesActualUse(entry: AuEntry | undefined, sizeM2: number | null,
  uses: string[], minSiteM2: number | undefined): boolean {
  if (!entry) return false;
  const [au, a2, siteArea] = entry;
  if (uses.length && !(uses.includes(au) || (uses.includes("parking") && a2 === "parking"))) return false;
  if (typeof minSiteM2 === "number" && Math.max(siteArea || 0, sizeM2 ?? 0) < minSiteM2) return false;
  return true;
}

export async function filterByActualUse<T extends { id: string; area_m2?: number | null }>(
  bucket: R2Bucket,
  rows: T[],
  uses: string[],
  minSiteM2: number | undefined,
): Promise<{ rows: T[]; missingLands: string[] }> {
  const prefixes = [...new Set(rows.map((r) => r.id.slice(0, 6)))];
  const files = new Map<string, Record<string, AuEntry> | null>();
  await Promise.all(prefixes.map(async (p) => {
    try {
      const obj = await bucket.get(`${AU_R2_PREFIX}${p}.json`);
      files.set(p, obj ? await obj.json<Record<string, AuEntry>>() : null);
    } catch {
      files.set(p, null);
    }
  }));
  const missing = new Set<string>();
  const kept = rows.filter((r) => {
    const f = files.get(r.id.slice(0, 6));
    if (!f) { missing.add(r.id.slice(0, 2)); return false; }
    const e = f[r.id];
    if (!matchesActualUse(e, r.area_m2 ?? null, uses, minSiteM2)) return false;
    // Carry the looked-up use into the result (D1 columns are not loaded yet).
    const row = r as unknown as Record<string, unknown>;
    row.actual_use ??= e![0];
    row.actual_use2 ??= e![1] || null;
    row.site_area_m2 ??= e![2] || null;
    return true;
  });
  return { rows: kept, missingLands: [...missing].sort() };
}

export const ACTUAL_USE_IS_CADASTRE =
  "Tatsächliche Nutzung = heutige Nutzung laut Liegenschaftskataster, kein Planungsrecht; „zusammenhängend“ heißt angrenzend, " +
  "nicht derselbe Eigentümer. / Actual use is the current use recorded in the cadastre, not zoning; a 'site' means " +
  "touching parcels, not one owner.";

/**
 * Search options that filter candidates by actual use / site size through the
 * R2 lookup files. Reads up to 2000 candidates (in the search's sort order),
 * so a broad search can miss matches further down: reported as `incomplete`.
 */
export function actualUsePostFilter(
  bucket: R2Bucket,
  uses: string[],
  minSiteM2: number | undefined,
  landNames: Record<string, string>,
  source: string,
): SearchOptions {
  const candidateLimit = 2000;
  return {
    source,
    candidateLimit,
    postFilter: async (rows) => {
      const { rows: kept, missingLands } = await filterByActualUse(bucket, rows, uses, minSiteM2);
      const warnings: SearchWarning[] = [{ code: "actual_use_is_cadastre", text: ACTUAL_USE_IS_CADASTRE }];
      if (missingLands.length) {
        const names = missingLands.map((l) => landNames[l] ?? l).join(", ");
        warnings.push({
          code: "actual_use_missing",
          text: `Tatsächliche Nutzung liegt noch nicht vor für: ${names} – Flurstücke dort sind nicht enthalten. / ` +
            `Actual use is not available yet for: ${names} – parcels there are not included.`,
        });
      }
      if (rows.length >= candidateLimit) {
        warnings.push({
          code: "incomplete",
          text: `Nur die ersten ${candidateLimit} Flurstücke der Suche wurden nach tatsächlicher Nutzung geprüft – ` +
            "es kann weitere Treffer geben; Gebiet oder Größe eingrenzen. / Only the first " +
            `${candidateLimit} parcels were checked for actual use – there may be more matches; narrow the area or size.`,
        });
      }
      return { rows: kept, warnings };
    },
  };
}
