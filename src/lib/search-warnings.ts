/**
 * Structured caveats for search results. Assistants tend to drop caveats
 * that live in prose (coverage_note), so the ones that change what a result
 * means are returned as a top-level `warnings` list: one blunt sentence each,
 * German then English, with a stable code.
 */
import { BRW_CITIES, BRW_NOT_OPEN, LAND_NAMES, isIngestedLand } from "./coverage.js";

export interface SearchWarning {
  code:
    | "no_planning_law"
    | "brw_gaps"
    | "value_is_estimate"
    | "buildings_estimate"
    | "coverage_gap"
    | "incomplete"
    | "actual_use_is_cadastre"
    | "actual_use_missing";
  text: string;
}

export interface WarningInputs {
  zoning?: string;
  has_building?: boolean;
  asset_class?: string[];
  min_brw_eur_m2?: number;
  max_brw_eur_m2?: number;
  min_land_value_eur?: number;
  max_land_value_eur?: number;
  min_floor_area_m2?: number;
  max_floor_area_m2?: number;
  sort: string;
  /** Länder (2-digit prefixes) the search area touches, when known. */
  lands: string[];
  failedShards: number;
}

export const NO_PLANNING_LAW =
  "Kein Bau- oder Planungsrecht geprüft: Diese Ergebnisse sagen nichts darüber aus, ob dort gebaut werden darf – " +
  "Bebauungspläne sind nicht als Suchfilter einbezogen (get_zoning zeigt den Plan je Flurstück, wo veröffentlicht), Baugenehmigungen sind nicht öffentlich. / " +
  "No zoning or permit data was applied: these results say nothing about whether building is allowed there — " +
  "zoning plans are not used as a search filter (get_zoning shows a parcel's plan where published) and building permits are not public.";

function landList(prefixes: string[]): string {
  return prefixes.map((p) => {
    const cities = Object.keys(BRW_CITIES[p] ?? {});
    return cities.length ? `${LAND_NAMES[p]} (außer/except ${cities.join(", ")})` : LAND_NAMES[p];
  }).join(", ");
}

export function searchWarnings(w: WarningInputs): SearchWarning[] {
  const out: SearchWarning[] = [];
  const usesClass = (w.asset_class?.length ?? 0) > 0;
  const usesBrw = usesClass || w.min_brw_eur_m2 !== undefined || w.max_brw_eur_m2 !== undefined ||
    w.min_land_value_eur !== undefined || w.max_land_value_eur !== undefined ||
    w.sort.startsWith("brw_") || w.sort.startsWith("value_");
  const usesBuildings = w.has_building !== undefined || w.min_floor_area_m2 !== undefined ||
    w.max_floor_area_m2 !== undefined || w.sort.startsWith("floor_area");

  // Buildability is what users usually mean with zoning, use, vacancy or
  // floor-area searches; none of it is answered by this data.
  if (w.zoning || w.has_building === false || usesClass || w.min_floor_area_m2 !== undefined ||
      w.max_floor_area_m2 !== undefined) {
    out.push({
      code: "no_planning_law",
      text: (w.zoning
        ? `Der Filter „${w.zoning}“ wurde nicht angewendet. / The filter “${w.zoning}” was not applied. `
        : "") + NO_PLANNING_LAW +
        (usesClass
          ? " Die Nutzungsklasse ist die Nutzung der Bodenrichtwertzone, nicht die tatsächliche Nutzung des Flurstücks. / " +
            "The asset class is the use of the land-value zone, not the parcel's actual use."
          : ""),
    });
  }

  if (usesBrw) {
    const gaps = w.lands.filter((p) => p in BRW_NOT_OPEN).sort();
    if (gaps.length) {
      out.push({
        code: "brw_gaps",
        text: `Keine offenen Bodenrichtwerte in ${landList(gaps)}: Flurstücke dort haben keinen Wert und fallen durch ` +
          "Filter auf Nutzungsklasse, Bodenrichtwert oder Bodenwert heraus – das heißt nicht, dass es dort nichts gibt. / " +
          `No open land values in ${landList(gaps).replace(/außer\/except/g, "except")}: parcels there have no value ` +
          "and are excluded by asset-class, land-value or value filters — that does not mean nothing exists there.",
      });
    }
  }

  if (w.min_land_value_eur !== undefined || w.max_land_value_eur !== undefined || w.sort.startsWith("value_")) {
    out.push({
      code: "value_is_estimate",
      text: "Bodenwert = Fläche × Bodenrichtwert – eine Schätzung, kein Marktpreis. / " +
        "Land value = size × standard land value — an estimate, not a market price.",
    });
  }

  if (usesBuildings) {
    out.push({
      code: "buildings_estimate",
      text: "Kein Gebäude im 3D-Modell heißt nicht, dass das Grundstück frei oder unbebaut ist; Geschossfläche ist geschätzt " +
        "(Grundfläche × Geschosse à 3 m); Thüringen hat noch keine Gebäudedaten. / " +
        "No building in the 3D model does not mean the land is vacant; floor area is estimated " +
        "(footprint × storeys of 3 m); Thüringen has no building data yet.",
    });
  }

  const uncovered = w.lands.filter((p) => !isIngestedLand(p)).sort();
  if (uncovered.length) {
    out.push({
      code: "coverage_gap",
      text: `Teile des Suchgebiets liegen in ${uncovered.map((p) => LAND_NAMES[p]).join(", ")}: dort gibt es keine offenen ` +
        "Flurstücksdaten, daher keine Treffer. / " +
        `Part of the search area lies in ${uncovered.map((p) => LAND_NAMES[p]).join(", ")}: no open parcel data ` +
        "exists there, so there are no results from that part.",
    });
  }

  if (w.failedShards > 0) {
    out.push({
      code: "incomplete",
      text: "Ein Teil des Suchgebiets konnte nicht rechtzeitig durchsucht werden – die Ergebnisse sind unvollständig. / " +
        "Part of the search area could not be searched in time — the results are incomplete.",
    });
  }
  return out;
}

/** Länder whose Gemeinden overlap a box (from the search index's Gemeinde bboxes). */
export async function landsInBox(db: D1Database, box: [number, number, number, number]): Promise<string[]> {
  const [minx, miny, maxx, maxy] = box;
  const rows = await db
    .prepare("SELECT DISTINCT land FROM places WHERE kind = 'gemeinde' AND minx <= ? AND maxx >= ? AND miny <= ? AND maxy >= ?")
    .bind(maxx, minx, maxy, miny)
    .all<{ land: string }>();
  return (rows.results ?? []).map((r) => r.land).filter(Boolean);
}
