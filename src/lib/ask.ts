/**
 * Chat search on the map: one sentence in, a result set on the map out.
 *
 * Claude only translates the sentence into search_parcels parameters
 * (structured output against a fixed schema, never free text). Our own
 * search runs them, stores the result set, and the map shows it. There is
 * no conversational answer: what the model could not map is reported as a
 * short note next to the server's warnings.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { ASSET_CLASSES, SORTS, type SearchParcelsArgs, type SortKey } from "../tools/parcels.js";
import { EXCLUSIONS, type Exclusion } from "./siting.js";
import { ACTUAL_USES } from "./actual-use.js";

/** Parsing a search sentence into fields: Benjamin's pick, cheap and fast. */
export const ASK_MODEL = "claude-haiku-5-5";
export const ASK_MAX_CHARS = 300;

const EXCLUDES = Object.keys(EXCLUSIONS) as [Exclusion, ...Exclusion[]];
const SORT_KEYS = Object.keys(SORTS) as [SortKey, ...SortKey[]];

// No nullable fields: structured outputs limit union-typed parameters, so
// "" and 0 mean "not set" and enums carry an explicit "any" / "default".
export const AskParams = z.object({
  understood: z.boolean().describe("false if the text is not a parcel/land search at all"),
  city: z.string().describe("Gemeinde/city name as written in German, e.g. 'Köln', 'Frankfurt am Main'; '' if none"),
  kreis: z.string().describe("Landkreis/Kreis name, e.g. 'Kreis Warendorf'; '' if none"),
  postcode: z.string().describe("5-digit German postcode; '' if none"),
  radius_km: z.number().describe("radius around the postcode or the named city centre (1-200); 0 if none"),
  min_m2: z.number().describe("minimum parcel size in m² (1 ha = 10000 m²); 0 if none"),
  max_m2: z.number().describe("maximum parcel size in m²; 0 if none"),
  actual_use: z.array(z.enum(ACTUAL_USES)).describe("current use per cadastre, e.g. parking for Parkplatz/Parkfläche, storage for Lager/Logistik, retail_services for Handel/Einzelhandel/Büro, industrial for Industrie/Gewerbe/Produktion, residential for Wohnen, arable/grassland for Acker/Wiese, farmstead for Hofstelle, utility for Ver-/Entsorgung; empty if not asked"),
  min_site_m2: z.number().describe("minimum area of the parcel together with touching parcels of the same use ('zusammenhängend', 'Areal', 'arrondiert'); 0 if none"),
  asset_class: z.array(z.enum(ASSET_CLASSES)).describe("ONLY when the text asks for the Bodenrichtwert zone's use / Baugebiet type; otherwise empty"),
  min_brw_eur_m2: z.number().describe("minimum Bodenrichtwert €/m²; 0 if none"),
  max_brw_eur_m2: z.number().describe("maximum Bodenrichtwert €/m²; 0 if none"),
  min_land_value_eur: z.number().describe("minimum estimated land value €; 0 if none"),
  max_land_value_eur: z.number().describe("maximum estimated land value €; 0 if none"),
  building: z.enum(["any", "built", "vacant"]).describe("built for bebaut; vacant for unbebaut/leer/Freifläche; any otherwise"),
  max_substation_km: z.number().describe("max km to a substation (Umspannwerk), for grid/data-centre/battery searches; 0 if none"),
  min_substation_kv: z.enum(["any", "110", "220", "380"]),
  exclude: z.array(z.enum(EXCLUDES)).describe("areas to exclude: Schutzgebiete, Natura 2000, Landschaftsschutz, Wasserschutz, Überschwemmungsgebiet"),
  sort: z.enum(["default", ...SORT_KEYS]).describe("default unless the text asks for an order"),
  zoning: z.string().describe("any zoning/Bebauungsplan/Baurecht wish, verbatim; '' if none. It cannot be applied"),
  owner_request: z.boolean().describe("true if the text asks about owners, companies, holdings or contacts"),
  not_mapped: z.string().describe("short German note of anything these fields cannot express; '' if everything was mapped"),
});
export type AskParams = z.infer<typeof AskParams>;

const SYSTEM = `You turn one search sentence (German or English) for land parcels (Flurstücke) in Germany into search fields for 1Sense, a map of open cadastre data. Fill only what the text asks for; leave everything else at its "not set" value ("" / 0 / empty list / any / default). Never invent a place, size or value.

Guidance:
- Sizes: "ab 3 ha" → min_m2 30000; "bis 800 m²" → max_m2 800. "zusammenhängend/Areal ab 5 ha" → min_site_m2 50000 (not min_m2).
- "bei/um/nahe <Ort>" with a distance → city + radius_km; "in <Ort>" → city only. A postcode goes to postcode.
- What land is used for today (Parkplatz, Lager, Gewerbe, Acker, Wohnen …) → actual_use. asset_class only for the Bodenrichtwert zone's use or the type of building area ("Baugebiet", "BRW-Zone").
- "unbebaut", "Freifläche", "leer" → building vacant; "bebaut" → building built. Building permission / Bebauungsplan wishes → zoning (verbatim), never anything else.
- Owners, companies, Eigentümer, contacts → owner_request true (not searchable here).
- Data-centre / battery / grid wishes: max_substation_km and min_substation_kv, plus exclude for protected areas if asked.
- Put anything else you could not map (prices per m² you cannot place, dates, ratings) in not_mapped, briefly, in German.`;

export interface AskResult {
  params: AskParams;
  usage: { input_tokens: number; output_tokens: number };
}

export async function parseAsk(apiKey: string, text: string): Promise<AskResult | { refusal: true } | null> {
  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 20_000 });
  const res = await client.messages.parse({
    model: ASK_MODEL,
    max_tokens: 4000,
    system: SYSTEM,
    output_config: { effort: "low", format: zodOutputFormat(AskParams) },
    messages: [{ role: "user", content: text }],
  });
  if (res.stop_reason === "refusal") return { refusal: true };
  if (!res.parsed_output) return null;
  return {
    params: res.parsed_output,
    usage: { input_tokens: res.usage.input_tokens, output_tokens: res.usage.output_tokens },
  };
}

const n = (v: number) => (Number.isFinite(v) && v > 0 ? v : undefined);
const str = (v: string) => (v.trim() ? v.trim() : undefined);

/** Fields -> search arguments. The map's view is the fallback search area. */
export function toSearchArgs(p: AskParams, viewBbox: number[] | null): SearchParcelsArgs {
  const hasPlace = Boolean(str(p.city) || str(p.kreis) || str(p.postcode));
  const radius = n(p.radius_km);
  const args: SearchParcelsArgs = {
    city: str(p.city),
    kreis: str(p.kreis),
    postcode: str(p.postcode),
    radius_km: str(p.postcode) || (str(p.city) && radius) ? radius : undefined,
    bbox: !hasPlace && viewBbox ? viewBbox : undefined,
    min_m2: n(p.min_m2),
    max_m2: n(p.max_m2),
    asset_class: p.asset_class.length ? [...p.asset_class] : undefined,
    min_brw_eur_m2: n(p.min_brw_eur_m2),
    max_brw_eur_m2: n(p.max_brw_eur_m2),
    min_land_value_eur: n(p.min_land_value_eur),
    max_land_value_eur: n(p.max_land_value_eur),
    has_building: p.building === "built" ? true : p.building === "vacant" ? false : undefined,
    max_substation_km: n(p.max_substation_km),
    min_substation_kv: p.min_substation_kv === "any" ? undefined : Number(p.min_substation_kv),
    exclude: p.exclude.length ? [...p.exclude] : undefined,
    sort: p.sort === "default" ? undefined : p.sort,
    zoning: str(p.zoning),
    limit: 100,
  };
  return args;
}
