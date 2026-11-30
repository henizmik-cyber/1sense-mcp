/** Zoning (Bauleitplan) coverage and shared lookup logic.
 *
 * Two layers, both in the dedicated DB_ZONING database (10 GB headroom kept
 * apart from the parcel shards):
 *  - Layer 1 "content": vectorized XPlanung Festsetzungen (bplan_zones) —
 *    Art der baulichen Nutzung, GRZ, GFZ per Baugebiets-Teilfläche.
 *  - Layer 2 "boundary": the nationwide plan index (bplan_plans) — every
 *    obtainable plan's Geltungsbereich with name + link, so any point can
 *    answer "inside which plan" even where the content is not digitized.
 *
 * Geometry lives in R2 (geo/bplan/…), queried exactly like Bodenrichtwert
 * zones: bbox candidates from D1, point-in-polygon against the R2 feature.
 */

import { type GeoJsonGeometry, pointInGeometry } from "./geo.js";
import { LAND_NAMES } from "./coverage.js";

/** Länder with vectorized plan CONTENT loaded (Festsetzungen in bplan_zones),
 * with the source + license line returned with each answer. Verified live
 * 2026-11-29 — see docs/zoning-inventory.md. */
export const ZONING_CONTENT_LANDS: Record<string, string> = {
  "01": "XPlanung Schleswig-Holstein, © GDI-SH / Gemeinden (dl-de/by-2.0) — only plans delivered to the Landesplattform (791); 676 with Festsetzungen",
  "02": "XPlanungsdaten Hamburg, Freie und Hansestadt Hamburg, BSW (dl-de/by-2.0) — 2,111 of 3,049 plans with Festsetzungen, the rest boundary+scan",
  "04": "XPlanung Bremen, Stadtgemeinde Bremen, SBMS (CC-BY) — 56 of 1,491 plans with Festsetzungen, the rest boundary+scan",
  "15": "XPlanung Sachsen-Anhalt, GDI-LSA (dl-de/zero-2.0) — 5,117 of 5,702 plans with Festsetzungen",
};

/**
 * Internal build: also serve plans whose license is ASSUMED rather than
 * stated open (migrations-zoning/0002 `license_status`). Set to false before
 * any public use — every query then keeps `license_status = 'open'` only.
 */
export const ZONING_INCLUDE_ASSUMED = true;

/** Länder whose plans are loaded only under an assumed license (internal). */
export const ZONING_ASSUMED_LANDS: Record<string, string> = {
  "03": "Niedersachsen: Minonexus compilation of ~100 municipal/Kreis sources — outlines only, no plan names; most sources state no license",
  "06": "Hessen: Minonexus compilation of ~160 municipal/Kreis sources — outlines only, no plan names; ~43% of outlines without a stated open license",
  "09": "Bayern: DiPlanPortal (names, status, portal link) plus Minonexus county/city outlines; CC BY-ND or no stated license",
  "10": "Saarland: per-Gemeinde INSPIRE services of the LVGL (names); no named open license",
};

/** Länder with plan BOUNDARIES loaded (Geltungsbereich + name + link only). */
export const ZONING_BOUNDARY_LANDS: Record<string, string> = {
  "05": "Räumliche Pläne nach BauGB NRW, © Land NRW (dl-de/by-2.0) — Umringe + Plan-PDF-Links",
  "07": "Metadaten Bebauungspläne RP, Zentrale Stelle GDI-RP (dl-de/by-2.0) — Umringe + Scan-Links",
  "08": "XPlanung BPL landesweit, © Geoportal Raumordnung Baden-Württemberg (dl-de/by-2.0) — Umringe (Teilabdeckung)",
  "11": "Bebauungsplanverfahren Berlin, Geoportal Berlin (dl-de/zero-2.0) — Umringe + Scan-PDF je Plan",
  "12": "Rechtswirksame Bebauungspläne, GL Berlin-Brandenburg (dl-de/by-2.0) — Umringe, keine Dokumentlinks",
  "13": "Bauleitpläne M-V, Ministerium für Inneres und Bau M-V (dl-de/by-2.0) — Umringe + Bauportal-Link",
  "14": "RAPIS Sachsen, Landesdirektion Sachsen (dl-de/by-2.0) — Umringe, keine Dokumentlinks",
  "16": "Bauleitplanung Thüringen, © GDI-Th (CC BY 4.0) — Umringe + PDF/georeferenzierte Scans",
};

/** Länder with no obtainable open Bauleitplan data (and why), so answers say
 * "not published openly" instead of a bare "no data". Filled per the live
 * inventory in docs/zoning-inventory.md. */
export const ZONING_NOT_OPEN: Record<string, string> = {
  "03": "Niedersachsen has no statewide open Bauleitplan dataset — plans are published per municipality only.",
  "06": "Hessen has no statewide open Bauleitplan dataset — only scattered per-Kreis/Kommune services with mixed licenses.",
  "09": "Bayern publishes statewide Bauleitplan layers only under CC BY-ND 4.0 (no derivatives) or without a stated license.",
  "10": "Saarland publishes Bauleitpläne without a named open license.",
};

/** Whether a Land's assumed-license plans are being served right now. */
function assumedServed(prefix: string): boolean {
  return ZONING_INCLUDE_ASSUMED && prefix in ZONING_ASSUMED_LANDS;
}

function landList(prefixes: string[]): string {
  return prefixes
    .map((p) => LAND_NAMES[p] ?? p)
    .sort()
    .join(", ");
}

export function zoningCoverageNote(): string {
  const content = landList(Object.keys(ZONING_CONTENT_LANDS));
  const boundary = landList(
    Object.keys(ZONING_BOUNDARY_LANDS).filter((p) => !(p in ZONING_CONTENT_LANDS)),
  );
  const assumed = ZONING_INCLUDE_ASSUMED ? landList(Object.keys(ZONING_ASSUMED_LANDS)) : "";
  return (
    `Zoning coverage: vectorized plan content (Art der Nutzung, GRZ/GFZ) for ${content || "no Land yet"}` +
    (boundary
      ? `; plan boundaries with links (content not openly digitized) for ${boundary}`
      : "") +
    (assumed
      ? `; plan boundaries under an assumed (not yet cleared) license — INTERNAL USE ONLY — for ${assumed}`
      : "") +
    ". Coverage within each Land is partial — absence of a plan in this answer never means no plan exists."
  );
}

export function zoningNoteForLand(prefix: string): string {
  const name = LAND_NAMES[prefix] ?? `Bundesland prefix ${prefix}`;
  if (prefix in ZONING_CONTENT_LANDS) return zoningCoverageNote();
  if (prefix in ZONING_BOUNDARY_LANDS) {
    return `For ${name} only plan boundaries and links are loaded — plan content (Festsetzungen) is not openly digitized there. ${zoningCoverageNote()}`;
  }
  if (assumedServed(prefix)) {
    return `${ZONING_ASSUMED_LANDS[prefix]}. These plans are served under an assumed license for internal use only. ${zoningCoverageNote()}`;
  }
  const why = ZONING_NOT_OPEN[prefix];
  return `${why ?? `No open Bauleitplan data is loaded for ${name} yet.`} ${zoningCoverageNote()}`;
}

export interface PlanRow {
  plan_id: string;
  land: string;
  name: string | null;
  municipality: string | null;
  plan_type: string | null;
  status: string | null;
  stichtag: string | null;
  level: string;
  link: string | null;
  source: string | null;
  geometry_key: string | null;
  license_status: string | null;
}

export interface ZoneRow {
  zone_id: string;
  plan_id: string;
  land: string;
  art_der_nutzung: string | null;
  allg_nutzung: string | null;
  grz: number | null;
  gfz: number | null;
  max_floors: number | null;
  geometry_key: string | null;
}

export interface PlanHit {
  plan_id: string;
  land: string;
  name: string | null;
  municipality: string | null;
  plan_type: string | null;
  status: string | null;
  stichtag: string | null;
  /** 'content' = Festsetzungen below; 'boundary' = outline + link only. */
  level: string;
  link: string | null;
  source: string | null;
  /** 'open' (stated open license) or 'assumed' (internal build only). */
  license_status: string;
  /** Set for boundary-level plans: the content is not openly digitized. */
  content_note?: string;
}

export interface ZoneHit {
  zone_id: string;
  plan_id: string;
  art_der_nutzung: string | null;
  allg_nutzung: string | null;
  grz: number | null;
  gfz: number | null;
  max_floors: number | null;
}

export interface ZoningResult {
  plans: PlanHit[];
  festsetzungen: ZoneHit[];
  /** Cheap derived signal, clearly labeled; never a legal statement. */
  derived: { inside_bplan: boolean; note: string };
}

export const BOUNDARY_CONTENT_NOTE =
  "Inhalt nicht offen digitalisiert — only the plan boundary and link are available as open data.";

export const DERIVED_SIGNAL_NOTE =
  "Derived signal only: inside_bplan says whether the point lies in a loaded B-Plan Geltungsbereich (§30 BauGB area). false does NOT mean Außenbereich — the plan may simply not be in the open data, and §34/§35 BauGB status is not derivable from this dataset.";

/** Only absolute http(s) URLs leave this module. Upstream URL fields carry
 * free text ("Nicht vorhanden") and are third-party input; the map panel
 * renders the link as an href, so anything else (javascript: …) is dropped. */
export function safeLink(link: string | null): string | null {
  return link && /^https?:\/\/[^\s"'<>]+$/i.test(link.trim()) ? link.trim() : null;
}

/** Max distinct R2 geometry files tested per lookup (same guard as BRW). */
const MAX_GEOMETRY_FETCHES = 25;

async function pointInR2Geometry(
  env: Env,
  cache: Map<string, boolean>,
  key: string | null,
  point: { lat: number; lng: number },
): Promise<boolean> {
  if (!key) return false;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  if (cache.size >= MAX_GEOMETRY_FETCHES) return false;
  let inside = false;
  const obj = await env.GEO.get(key);
  if (obj) {
    try {
      const feature = (await obj.json()) as { geometry?: GeoJsonGeometry };
      inside = !!feature.geometry && pointInGeometry(point, feature.geometry);
    } catch {
      // Unparseable geometry: skip, never guess.
    }
  }
  cache.set(key, inside);
  return inside;
}

/** All plans (and, where vectorized, Festsetzungen) at a WGS84 point. */
export async function zoningAtPoint(
  env: Env,
  point: { lat: number; lng: number },
): Promise<ZoningResult> {
  const { results: planCands } = await env.DB_ZONING.prepare(
    `SELECT plan_id, land, name, municipality, plan_type, status, stichtag,
            level, link, source, geometry_key, license_status
     FROM bplan_plans
     WHERE minx <= ?1 AND maxx >= ?1 AND miny <= ?2 AND maxy >= ?2
       ${ZONING_INCLUDE_ASSUMED ? "" : "AND license_status = 'open'"}
     ORDER BY (maxx - minx) * (maxy - miny) ASC
     LIMIT 60`,
  )
    .bind(point.lng, point.lat)
    .all<PlanRow>();

  const cache = new Map<string, boolean>();
  const plans: PlanHit[] = [];
  for (const p of planCands) {
    if (!(await pointInR2Geometry(env, cache, p.geometry_key, point))) continue;
    plans.push({
      plan_id: p.plan_id,
      land: p.land,
      name: p.name,
      municipality: p.municipality,
      plan_type: p.plan_type,
      status: p.status,
      stichtag: p.stichtag,
      level: p.level,
      link: safeLink(p.link),
      source: p.source,
      license_status: p.license_status ?? "open",
      ...(p.level === "boundary" ? { content_note: BOUNDARY_CONTENT_NOTE } : {}),
    });
  }

  const festsetzungen: ZoneHit[] = [];
  const contentPlans = plans.filter((p) => p.level === "content").map((p) => p.plan_id);
  if (contentPlans.length > 0) {
    const zoneCache = new Map<string, boolean>();
    const placeholders = contentPlans.map(() => "?").join(", ");
    const { results: zoneCands } = await env.DB_ZONING.prepare(
      `SELECT zone_id, plan_id, land, art_der_nutzung, allg_nutzung, grz, gfz,
              max_floors, geometry_key
       FROM bplan_zones
       WHERE plan_id IN (${placeholders})
         AND minx <= ?${contentPlans.length + 1} AND maxx >= ?${contentPlans.length + 1}
         AND miny <= ?${contentPlans.length + 2} AND maxy >= ?${contentPlans.length + 2}
       ORDER BY (maxx - minx) * (maxy - miny) ASC
       LIMIT 40`,
    )
      .bind(...contentPlans, point.lng, point.lat)
      .all<ZoneRow>();
    for (const zone of zoneCands) {
      if (!(await pointInR2Geometry(env, zoneCache, zone.geometry_key, point))) continue;
      festsetzungen.push({
        zone_id: zone.zone_id,
        plan_id: zone.plan_id,
        art_der_nutzung: zone.art_der_nutzung,
        allg_nutzung: zone.allg_nutzung,
        grz: zone.grz,
        gfz: zone.gfz,
        max_floors: zone.max_floors,
      });
    }
  }

  // Only Bebauungspläne count for the §30 signal — an FNP covers whole cities.
  const insideBplan = plans.some((p) => p.plan_type !== "FP");
  return {
    plans,
    festsetzungen,
    derived: { inside_bplan: insideBplan, note: DERIVED_SIGNAL_NOTE },
  };
}
