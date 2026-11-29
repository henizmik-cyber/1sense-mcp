/** Data-center siting attributes (parcels >= 0.5 ha): nearest substations
 * from OpenStreetMap (ODbL, own table parcel_grid), protected/flood areas
 * (BfN, BfG) and nearby generation (MaStR) in parcel_site. Grid connection
 * capacity is NOT public and is never stated. */

export const SITING_JOIN = `SELECT p.*, g.d110_m, g.d220_m, g.d380_m, g.sub_kv, g.sub_osm,
  s.prot_pct, s.n2k_pct, s.lsg_pct, s.wsg_pct, s.flood_pct,
  s.gen_wind_mw, s.gen_solar_mw, s.gen_other_mw
  FROM parcels p
  LEFT JOIN parcel_grid g ON g.id = p.id
  LEFT JOIN parcel_site s ON s.id = p.id`;

export interface SitingRow {
  d110_m?: number | null;
  d220_m?: number | null;
  d380_m?: number | null;
  sub_kv?: number | null;
  sub_osm?: string | null;
  prot_pct?: number | null;
  n2k_pct?: number | null;
  lsg_pct?: number | null;
  wsg_pct?: number | null;
  flood_pct?: number | null;
  gen_wind_mw?: number | null;
  gen_solar_mw?: number | null;
  gen_other_mw?: number | null;
}

export const EXCLUSIONS = {
  protected: "prot_pct",
  natura2000: "n2k_pct",
  landscape_protection: "lsg_pct",
  water_protection: "wsg_pct",
  flood: "flood_pct",
} as const;
export type Exclusion = keyof typeof EXCLUSIONS;

export const KV_CLASSES = [110, 220, 380] as const;

export interface Siting {
  substations: {
    /** km from the parcel edge to the nearest substation of at least that voltage */
    nearest_km: { "110kv": number | null; "220kv": number | null; "380kv": number | null };
    nearest_110kv_plus: { kv: number | null; osm_id: string | null } | null;
    source: string;
  } | null;
  constraints_pct: {
    protected: number;
    natura2000: number;
    landscape_protection: number;
    water_protection: number;
    flood: number;
    source: string;
  } | null;
  generation_within_10km_mw: { wind: number; solar: number; other: number; source: string } | null;
  grid_capacity: string;
}

export const OSM_SOURCE =
  "OpenStreetMap power infrastructure, © OpenStreetMap contributors, ODbL 1.0 (distances derived by 1Sense; available under ODbL on request)";
export const CONSTRAINT_SOURCE =
  "Schutzgebiete © Bundesamt für Naturschutz (BfN) 2026 (not for planning purposes); Wasserschutz- und Überschwemmungsgebiete © WasserBLIcK/BfG und zuständige Behörden der Länder, CC BY 4.0, as reported by the Länder";
export const MASTR_SOURCE =
  "Datenquelle: Marktstammdatenregister, © Bundesnetzagentur, dl-de/by-2.0 (units >= 1 MW in operation, within 10 km of the parcel centre; large power plants the register publishes without coordinates are placed at the matching OpenStreetMap power plant in their municipality or district, else at its centre, so their distance is approximate)";
export const CAPACITY_NOTE =
  "Available grid connection capacity is not public. Ask the transmission system operator (Amprion, TenneT, 50Hertz, TransnetBW) or, below 110 kV, the local distribution grid operator.";

const km = (m: number | null | undefined) =>
  m === null || m === undefined ? null : Math.round(m / 100) / 10;

export function toSiting(r: SitingRow): Siting | null {
  const hasGrid = r.d110_m !== null && r.d110_m !== undefined;
  const hasSite = r.prot_pct !== null && r.prot_pct !== undefined;
  if (!hasGrid && !hasSite) return null;
  const gen = r.gen_wind_mw !== null && r.gen_wind_mw !== undefined;
  return {
    substations: hasGrid
      ? {
          nearest_km: { "110kv": km(r.d110_m), "220kv": km(r.d220_m), "380kv": km(r.d380_m) },
          nearest_110kv_plus: r.sub_osm ? { kv: r.sub_kv ?? null, osm_id: r.sub_osm } : null,
          source: OSM_SOURCE,
        }
      : null,
    constraints_pct: hasSite
      ? {
          protected: r.prot_pct ?? 0,
          natura2000: r.n2k_pct ?? 0,
          landscape_protection: r.lsg_pct ?? 0,
          water_protection: r.wsg_pct ?? 0,
          flood: r.flood_pct ?? 0,
          source: CONSTRAINT_SOURCE,
        }
      : null,
    generation_within_10km_mw: gen
      ? { wind: r.gen_wind_mw ?? 0, solar: r.gen_solar_mw ?? 0, other: r.gen_other_mw ?? 0, source: MASTR_SOURCE }
      : null,
    grid_capacity: CAPACITY_NOTE,
  };
}

/** Transmission system operators' grid-connection pages; likely one per Land. */
export const TSO_LINKS = {
  Amprion: "https://www.amprion.net/Strommarkt/Netzkunden/Netzanschluss/",
  TenneT: "https://www.tennet.eu/de/strommarkt/kunden-deutschland/netzanschlussanfragen",
  "50Hertz": "https://www.50hertz.com/de/Vertragspartner/Netzkunden/Netzanschluss",
  TransnetBW: "https://www.transnetbw.de/de/transparenz/netzzugang-und-entgelt/reifegradverfahren",
} as const;

/** Control area by Land where it is unambiguous (HE, NI-west, BY are split). */
export const LIKELY_TSO: Record<string, keyof typeof TSO_LINKS> = {
  "01": "TenneT", "02": "50Hertz", "04": "TenneT", "05": "Amprion", "07": "Amprion",
  "08": "TransnetBW", "10": "Amprion", "11": "50Hertz", "12": "50Hertz", "13": "50Hertz",
  "14": "50Hertz", "15": "50Hertz", "16": "50Hertz",
};
