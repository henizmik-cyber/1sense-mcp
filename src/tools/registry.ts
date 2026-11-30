import { ACTUAL_USES, ACTUAL_USE_SEARCH } from "../lib/actual-use.js";
import { z, type ZodRawShape } from "zod";
import type { ToolContext } from "../lib/types.js";
import {
  ASSET_CLASSES,
  SORTS,
  type SortKey,
  estimateBuildable,
  getParcel,
  searchParcels,
} from "./parcels.js";
import { EXCLUSIONS, type Exclusion } from "../lib/siting.js";
import { getBodenrichtwert } from "./bodenrichtwert.js";
import { getZoning } from "./zoning.js";
import { findCompany } from "./companies.js";
import { companyProperties, getOwnerChain } from "./gated.js";
import { requestAccess } from "./access.js";

export interface ToolAnnotations {
  title: string;
  readOnlyHint: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
}

export interface ToolDef {
  name: string;
  description: string;
  schema: ZodRawShape;
  annotations: ToolAnnotations;
  /** request_access must work even when the anonymous budget is used up. */
  rateLimitExempt?: boolean;
  /** Renders the in-chat map (MCP Apps) in hosts that support it. */
  mapView?: boolean;
  handler: (ctx: ToolContext, args: never) => Promise<unknown>;
}

export const TOOLS: ToolDef[] = [
  {
    name: "search_parcels",
    annotations: { title: "Search parcels", readOnlyHint: true },
    mapView: true,
    description:
      "Search German land parcels (Flurstücke) by city, Kreis, bounding box, or radius around a postcode or point, filter by asset class, size, Bodenrichtwert, estimated land value and buildings, and sort. Coverage: most of Germany from the Länder's open cadastre data — Bavaria publishes none; the response's coverage_note lists the Länder loaded. Each result carries parcel id, size, location, asset class (the Bodenrichtwert zone's use), Bodenrichtwert, estimated land value (size × BRW, not a price), LoD2 building figures and a map link (opens the parcel on 1sensedata.com/map); `map_url` opens all results highlighted on the map — give it to the user, it stays valid for 90 days and can be shared; parcels >= 0.5 ha also carry siting data (nearest substations by voltage from OpenStreetMap, overlap with protected/water-protection/flood areas, generation capacity within 10 km; their data sources are listed once in `siting_sources`). Grid connection capacity is not public and is never stated. The results make no statement about whether building is allowed: zoning plans are not included and building-permit data is not public in Germany. When the response has `warnings`, show them to the user verbatim — they change what the results mean.",
    schema: {
      city: z
        .string()
        .optional()
        .describe('Gemeinde or Gemarkung name, e.g. "Köln" or "Hannover"'),
      kreis: z
        .string()
        .optional()
        .describe('Kreis / kreisfreie Stadt, e.g. "Region Hannover" or "Landkreis Görlitz" (alone, or to narrow `city`)'),
      bbox: z
        .array(z.number())
        .length(4)
        .optional()
        .describe("WGS84 bounding box [minLng, minLat, maxLng, maxLat], at most 1° × 1° without city/kreis"),
      postcode: z
        .string()
        .regex(/^\d{5}$/)
        .optional()
        .describe('German 5-digit postcode (PLZ), e.g. "51063": radius search around the centre of the postcode area'),
      center: z
        .array(z.number())
        .length(2)
        .optional()
        .describe("Radius search centre [lng, lat] in WGS84 (use with radius_km)"),
      radius_km: z
        .number()
        .min(0.05)
        .max(200)
        .optional()
        .describe("Radius in km around `center` or `postcode` (default 5, max 200); results carry distance_km and default to sort distance_asc; above 25 km only distance_asc is allowed (all filters still apply)"),
      asset_class: z
        .array(z.enum(ASSET_CLASSES))
        .optional()
        .describe("Asset classes to include (use of the parcel's Bodenrichtwert zone; parcels outside open BRW coverage have none)"),
      ...(ACTUAL_USE_SEARCH !== "off"
        ? {
            actual_use: z
              .array(z.enum(ACTUAL_USES))
              .optional()
              .describe("Actual use recorded in the cadastre (ALKIS tatsächliche Nutzung, dominant use by area; parking also matches parcels where a car park covers >= 20 %). Not zoning: says nothing about what may be built. Länder without actual use yet are reported in the warnings"),
            min_site_m2: z
              .number()
              .min(0)
              .optional()
              .describe("Minimum m² of the parcel together with touching parcels of the same actual-use family (a 'site'). Adjacent parcels usually have different owners"),
          }
        : {}),
      min_m2: z.number().min(0).optional().describe("Minimum parcel size in m²"),
      max_m2: z.number().min(0).optional().describe("Maximum parcel size in m²"),
      min_brw_eur_m2: z.number().min(0).optional().describe("Minimum Bodenrichtwert in EUR/m²"),
      max_brw_eur_m2: z.number().min(0).optional().describe("Maximum Bodenrichtwert in EUR/m²"),
      min_land_value_eur: z.number().min(0).optional().describe("Minimum estimated land value (size × Bodenrichtwert) in EUR"),
      max_land_value_eur: z.number().min(0).optional().describe("Maximum estimated land value (size × Bodenrichtwert) in EUR"),
      min_floor_area_m2: z.number().min(0).optional().describe("Minimum estimated building floor area from LoD2 in m²"),
      max_floor_area_m2: z.number().min(0).optional().describe("Maximum estimated building floor area from LoD2 in m²"),
      has_building: z.boolean().optional().describe("true: only parcels with a LoD2 building; false: only parcels without"),
      max_substation_km: z
        .number()
        .min(0)
        .max(50)
        .optional()
        .describe("Siting: max distance from the parcel edge to the nearest substation (OpenStreetMap) in km; parcels >= 0.5 ha only"),
      min_substation_kv: z
        .union([z.literal(110), z.literal(220), z.literal(380)])
        .optional()
        .describe("Siting: minimum substation voltage for max_substation_km / sort=substation_asc (default 110)"),
      exclude: z
        .array(z.enum(Object.keys(EXCLUSIONS) as [Exclusion, ...Exclusion[]]))
        .optional()
        .describe("Siting: exclude parcels overlapping these areas (BfN protected areas, Natura 2000, Landschaftsschutz, Wasserschutz, festgesetzte Überschwemmungsgebiete); parcels >= 0.5 ha only"),
      sort: z
        .enum(Object.keys(SORTS) as [SortKey, ...SortKey[]])
        .optional()
        .describe("Sort order, default area_desc (distance_asc for radius searches); value = estimated land value; substation_asc = nearest substation first; distance_asc = nearest to the radius centre; missing values sort last"),
      zoning: z
        .string()
        .optional()
        .describe("Zoning keyword — NOT applied as a search filter (zoning coverage is partial; use get_zoning per parcel); if passed, the response carries a `no_planning_law` warning that must be shown to the user"),
      limit: z.number().int().min(1).max(100).optional().describe("Max results, default 20"),
    },
    handler: searchParcels,
  },
  {
    name: "get_parcel",
    annotations: { title: "Get parcel details", readOnlyHint: true },
    description:
      "Look up one parcel by Flurstückskennzeichen: geometry (GeoJSON), size, Gemarkung/Flur, approximate neighbors, map link. Coverage: most of Germany (not Bavaria); every response states its coverage.",
    schema: {
      parcel_id: z
        .string()
        .describe('Flurstückskennzeichen, e.g. "05 2601 007 00123" or "052601007001230000"'),
    },
    handler: getParcel,
  },
  {
    name: "get_bodenrichtwert",
    annotations: { title: "Get Bodenrichtwert (land value)", readOnlyHint: true },
    description:
      "Official standard land value (Bodenrichtwert) for a parcel id or WGS84 point: EUR/m², Stichtag (Stand), Nutzungsart, with the source per Land. Available only where a Land publishes Bodenrichtwerte as open data (e.g. NRW, Niedersachsen, Bremen, Hamburg, Hessen, Rheinland-Pfalz, Berlin, Brandenburg, Mecklenburg-Vorpommern, Sachsen-Anhalt, Thüringen, and the cities Leipzig, Chemnitz, Dresden); elsewhere the response says why none is available.",
    schema: {
      parcel_id: z.string().optional().describe("Flurstückskennzeichen (alternative to lat/lng)"),
      lat: z.number().min(-90).max(90).optional().describe("WGS84 latitude"),
      lng: z.number().min(-180).max(180).optional().describe("WGS84 longitude"),
    },
    handler: getBodenrichtwert,
  },
  {
    name: "get_zoning",
    annotations: { title: "Get zoning (Bauleitplan)", readOnlyHint: true },
    description:
      "Zoning for a parcel id or WGS84 point from open Bauleitplan (XPlanung) data: the B-Plan(s) covering the point with name, status, date and link, plus vectorized Festsetzungen (Art der baulichen Nutzung, GRZ, GFZ) where a Land publishes plan content openly. Coverage is partial and stated in every response: some Länder have full plan content, some only plan boundaries with links (\"Inhalt nicht offen digitalisiert\"), some none — a missing plan never means no plan exists. The derived inside_bplan flag is clearly labeled and is not a legal Innen-/Außenbereich determination.",
    schema: {
      parcel_id: z.string().optional().describe("Flurstückskennzeichen (alternative to lat/lng)"),
      lat: z.number().min(-90).max(90).optional().describe("WGS84 latitude"),
      lng: z.number().min(-180).max(180).optional().describe("WGS84 longitude"),
    },
    handler: getZoning,
  },
  {
    name: "find_company",
    annotations: { title: "Find company", readOnlyHint: true },
    description:
      "Find German companies by name or register number (e.g. HRB). Returns register court, seat, status, purpose, SPV indicator, officers (legal entities only — natural persons are never returned) and related entities by name pattern.",
    schema: {
      query: z.string().describe('Company name or register number, e.g. "Objekt Köln" or "HRB 12345"'),
    },
    handler: findCompany,
  },
  {
    name: "estimate_buildable",
    annotations: { title: "Estimate buildable area", readOnlyHint: true },
    description:
      "Rough gross-floor-area estimate for a parcel from default GRZ/floor values. Clearly labeled estimate; no zoning or LoD2 height data is used. It says nothing about whether building is allowed: zoning plans are not included and building-permit data is not public in Germany. Coverage: wherever parcels are loaded (not Bavaria).",
    schema: {
      parcel_id: z.string().describe("Flurstückskennzeichen"),
    },
    handler: estimateBuildable,
  },
  {
    name: "get_owner_chain",
    annotations: { title: "Get owner chain (early access)", readOnlyHint: true },
    description:
      "Ownership chain for a parcel (owner entity, intermediate holdings). Early-access feature: returns a locked preview with counts and structure depth — never personal data.",
    schema: {
      parcel_id: z.string().describe("Flurstückskennzeichen"),
    },
    handler: getOwnerChain,
  },
  {
    name: "company_properties",
    annotations: { title: "Company property holdings (early access)", readOnlyHint: true },
    description:
      "Properties held by a company. Early-access feature: returns a locked preview (property count + cities only).",
    schema: {
      company_id: z.string().optional().describe("Company id from find_company"),
      name: z.string().optional().describe("Company name (alternative to company_id)"),
    },
    handler: companyProperties,
  },
  {
    name: "request_access",
    annotations: { title: "Request early access", readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    description:
      "Request early access to 1Sense Data: owner chains, company-property links and higher rate limits. Takes your email and use case, records the request, returns a confirmation.",
    schema: {
      email: z.string().describe("Contact email address"),
      use_case: z.string().describe("One or two sentences: what do you want to do with the data?"),
      source_tool: z
        .string()
        .optional()
        .describe("Optional: which tool led you here (e.g. get_owner_chain)"),
    },
    rateLimitExempt: true,
    handler: requestAccess,
  },
];
