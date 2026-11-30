/**
 * Actual use: the land use recorded in the cadastre (ALKIS tatsächliche
 * Nutzung), per parcel the dominant use by area. Not zoning, and no statement
 * about what may be built. Taxonomy kept in sync with
 * scripts/ingest/derive_actual_use.py.
 */

/**
 * Search by actual use needs the D1 columns of migration 0010 / shard 0004
 * filled (one row write per parcel). Until then the parameters stay hidden;
 * the map already filters on the same data from the parcel tiles.
 */
export const ACTUAL_USE_LIVE = false;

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

/** Länder (2-digit prefixes) whose parcels carry actual use. */
export const ACTUAL_USE_LANDS = ["02", "03", "04", "05", "06", "08", "12", "13", "14"] as const;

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
