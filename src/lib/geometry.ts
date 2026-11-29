/** Parcel geometry lookups in R2.
 *
 * Geometry is stored per Flur (geo/parcels/<land>/<gem>/<flur>.json). Baden-
 * Württemberg ships one file per Gemarkung (Flur 000) with up to ~60k parcels,
 * so those files are also split into buckets by Zähler
 * (scripts/ingest/split_bw_geometry.py): <key without .json>/<zaehler // 250>.json.
 * The bucket is read first; the whole file stays as the fallback. */

export const BW_BUCKET = 250; // keep in sync with split_bw_geometry.py

export function geometryKeys(land: string, key: string, zaehler: string): string[] {
  const n = Number.parseInt(zaehler, 10);
  if (land === "08" && key.endsWith(".json") && Number.isFinite(n)) {
    return [`${key.slice(0, -".json".length)}/${Math.floor(n / BW_BUCKET)}.json`, key];
  }
  return [key];
}

export interface GeometryLookup {
  geometry: unknown;
  note?: string;
}

export async function parcelGeometry(
  env: Env,
  row: { id: string; land: string; zaehler: string; geometry_key: string | null },
): Promise<GeometryLookup> {
  if (!row.geometry_key) return { geometry: null, note: "No geometry ingested for this parcel yet." };
  for (const key of geometryKeys(row.land, row.geometry_key, row.zaehler)) {
    const obj = await env.GEO.get(key);
    if (!obj) continue;
    try {
      const fc = (await obj.json()) as {
        features?: { properties?: { id?: string }; geometry?: unknown }[];
      };
      const geometry = fc.features?.find((f) => f.properties?.id === row.id)?.geometry;
      if (geometry) return { geometry };
    } catch {
      return { geometry: null, note: "Stored geometry file could not be parsed." };
    }
  }
  return { geometry: null, note: "No geometry ingested for this parcel yet." };
}
