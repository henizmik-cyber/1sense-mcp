/**
 * MCP Apps: the 1Sense map inside Claude/ChatGPT chats.
 *
 * search_parcels declares `_meta.ui.resourceUri = MAP_APP_URI`; hosts with
 * MCP Apps support read that resource and render it in a sandboxed iframe
 * next to the tool result. Hosts without support ignore it and show the
 * plain result (with map_url) as before — the view is additive.
 *
 * The view embeds the live map (1sensedata.com/map?s=<id>&embed=1) as a
 * nested frame, so the chat shows exactly the site's map: highlighted
 * parcels, numbered dots, list ⇄ Flurstück sidebar, stepper, Early Access
 * card. Its CSP allows only that one frame origin; it loads nothing else.
 */
import { MAP_APP_JS } from "./map-app-client.generated.js";
import { PARCELS_TILESET } from "../lib/tilesets.js";

export const MCP_APP_MIME = "text/html;profile=mcp-app";
/** Tool-result `_meta` key carrying the view's compact data. */
export const MAP_VIEW_META_KEY = "com.1sensedata/map-view";


/** Resource `_meta`: what the sandbox may load. The view draws the map
 * itself: MapLibre/PMTiles scripts, CSS and worker from unpkg, the basemap
 * (style, tiles, glyphs, sprites) from OpenFreeMap, parcel tiles and facts
 * from 1sensedata.com. No embedded websites. */
export const MAP_APP_RESOURCE_META = {
  ui: {
    csp: {
      connectDomains: ["https://1sensedata.com", "https://tiles.openfreemap.org", "https://unpkg.com"],
      resourceDomains: ["https://unpkg.com", "https://tiles.openfreemap.org"],
    },
    prefersBorder: true,
  },
};

const STYLE = `
:root { --ink: #1f2322; --paper: #fbf8f5; --sand: #f4efec; --rule: rgba(31,35,34,0.14); --accent: #C05B2E; color-scheme: light; }
* { box-sizing: border-box; }
html, body { margin: 0; background: var(--paper); color: var(--ink);
  font: 13px/1.4 "Instrument Sans", system-ui, -apple-system, "Segoe UI", sans-serif; }
header { display: flex; align-items: center; gap: 10px; padding: 9px 12px; border-bottom: 1px solid var(--rule); }
.brand { font-weight: 600; letter-spacing: 0.06em; font-size: 12px; white-space: nowrap; }
.brand b { color: var(--accent); font-weight: 600; }
#count { font-weight: 500; white-space: nowrap; }
#q { flex: 1; min-width: 0; color: rgba(31,35,34,0.65); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
header button, header a { font: inherit; font-size: 12.5px; white-space: nowrap; }
header button { border: 1px solid var(--rule); background: #fff; border-radius: 999px; padding: 3px 10px; cursor: pointer; color: var(--ink); }
header a { color: var(--accent); text-decoration: none; font-weight: 500; }
#warn { padding: 7px 12px; background: #fdf3e7; border-bottom: 1px solid rgba(192,91,46,0.25); font-size: 12.5px; color: var(--ink); }
#warn p { margin: 2px 0; padding-left: 18px; position: relative; }
#warn p::before { content: "!"; position: absolute; left: 0; top: 0; width: 13px; height: 13px; border-radius: 50%; background: var(--accent); color: #fff; font-size: 10px; font-weight: 700; text-align: center; line-height: 13px; margin-top: 2px; }
#stage { position: relative; height: 540px; background: var(--sand); overflow: hidden; }
body.fullscreen #stage { height: calc(100vh - 96px); }
#map { position: absolute; inset: 0; }
#svg { position: absolute; inset: 0 310px 0 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; padding: 14px; background: var(--sand); z-index: 1; }
#svg .frame { fill: #fbf8f5; stroke: rgba(31,35,34,0.12); }
#svg .dot.out circle { opacity: 0.45; }
#svg .cap { font-size: 12px; color: rgba(31,35,34,0.6); text-align: center; max-width: 440px; }
#svg .cap.warn { color: var(--ink); background: #fff; border: 1px solid var(--rule); border-radius: 8px; padding: 7px 10px; }
body.live #svg { display: none; }
#svg svg { width: 100%; max-height: calc(100% - 40px); }
#svg .dot { cursor: pointer; }
#svg circle { fill: var(--accent); stroke: #fff; stroke-width: 2; }
#svg text { fill: #fff; font-size: 13px; text-anchor: middle; font-weight: 600; pointer-events: none; }
#side { position: absolute; z-index: 2; top: 10px; right: 10px; bottom: 10px; width: 290px; background: #fff;
  border: 1px solid rgba(31,35,34,0.08); border-radius: 10px; box-shadow: 0 2px 14px rgba(31,35,34,0.14); display: flex; flex-direction: column; overflow: hidden; }
#rows { list-style: none; margin: 0; padding: 0; overflow-y: auto; flex: 1; }
#rows li { display: grid; grid-template-columns: 22px 1fr auto; gap: 1px 8px; padding: 8px 10px; border-bottom: 1px solid rgba(31,35,34,0.07); cursor: pointer; }
#rows li:hover { background: var(--sand); }
#rows li.on { background: var(--sand); box-shadow: inset 3px 0 0 var(--accent); }
.rk { grid-row: span 2; width: 20px; height: 20px; border-radius: 50%; background: var(--accent); color: #fff; font-size: 10.5px; display: flex; align-items: center; justify-content: center; }
.loc { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sz { text-align: right; font-weight: 500; white-space: nowrap; }
.sub { color: rgba(31,35,34,0.6); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.val { text-align: right; color: rgba(31,35,34,0.6); font-size: 12px; white-space: nowrap; }
.det { grid-column: 2 / 4; justify-self: start; margin-top: 4px; font: inherit; font-size: 12px; padding: 2px 10px; border: 1px solid var(--accent); border-radius: 999px; background: #fff; color: var(--accent); cursor: pointer; }
.hint { padding: 7px 10px; font-size: 11px; color: rgba(31,35,34,0.5); border-bottom: 1px solid var(--rule); }
#panel { display: none; flex: 1; overflow-y: auto; padding: 10px 12px 14px; }
body.panel #panel { display: block; }
body.panel #rows, body.panel .hint { display: none; }
.nav { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 12px; margin-bottom: 8px; }
.nav button { font: inherit; border: 0; background: none; color: var(--accent); cursor: pointer; padding: 0; text-align: left; }
.step { display: flex; align-items: center; gap: 5px; white-space: nowrap; color: rgba(31,35,34,0.7); }
.step button { width: 24px; height: 24px; border: 1px solid var(--rule); border-radius: 50%; color: var(--ink); background: #fff; text-align: center; }
.step button:disabled { opacity: 0.35; cursor: default; }
.kick { font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: rgba(31,35,34,0.55); }
#pid { font-family: Petrona, Georgia, serif; font-size: 17px; font-weight: 600; margin: 1px 0 8px; }
.facts .f { display: flex; justify-content: space-between; gap: 10px; padding: 5px 0; border-top: 1px solid rgba(31,35,34,0.07); font-size: 12.5px; }
.facts .f span { color: rgba(31,35,34,0.6); }
.facts .f b { font-weight: 500; text-align: right; }
.small { font-size: 11px; color: rgba(31,35,34,0.55); margin: 8px 0; }
.load { color: rgba(31,35,34,0.6); padding: 6px 0; }
.lock { background: var(--sand); border: 1px solid var(--rule); border-radius: 10px; padding: 10px 12px; margin-top: 10px; }
.lock p { margin: 4px 0 8px; font-size: 12px; color: rgba(31,35,34,0.75); }
.lock button { width: 100%; font: inherit; font-weight: 500; color: #fff; background: var(--accent); border: 0; border-radius: 8px; padding: 8px; cursor: pointer; }
#site { display: block; margin-top: 10px; font: inherit; font-size: 12.5px; color: var(--accent); background: none; border: 0; padding: 0; cursor: pointer; }
#note { position: absolute; z-index: 3; left: 12px; bottom: 12px; right: 312px; background: #fff; border: 1px solid var(--rule); border-radius: 8px; padding: 8px 10px; font-size: 12px; }
footer { padding: 7px 12px 9px; border-top: 1px solid var(--rule); font-size: 11px; color: rgba(31,35,34,0.6); }
footer a { color: inherit; }
#cov { margin-bottom: 3px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.maplibregl-ctrl-attrib { font-size: 10px; }
@media (max-width: 559px) {
  #stage { height: 600px; }
  #svg { inset: 0 0 50% 0; }
  #side { top: auto; left: 0; right: 0; bottom: 0; width: 100%; height: 50%; border-radius: 12px 12px 0 0; }
  #note { right: 12px; bottom: calc(50% + 10px); }
  #q, #open .long { display: none; }
}
`;

export function mapAppHtml(): string {
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>1Sense Karte</title>
<style>${STYLE}</style>
</head>
<body>
<header>
  <span class="brand"><b>1SENSE</b> ·</span>
  <span id="count">Lade Ergebnisse …</span>
  <span id="q"></span>
  <button id="full" type="button" hidden>Vollbild</button>
  <a id="open" href="https://1sensedata.com/map" hidden><span class="long">In voller Karte </span>öffnen ↗</a>
</header>
<div id="warn" hidden></div>
<div id="stage">
  <div id="map"></div>
  <div id="svg"></div>
  <div id="side">
    <div class="hint">Klick zeigt das Flurstück auf der Karte, Doppelklick öffnet die Details.</div>
    <ol id="rows"></ol>
    <div id="panel">
      <div class="nav"><button id="back" type="button">← Zurück</button>
        <span class="step"><button id="prev" type="button" aria-label="Vorheriges Ergebnis">‹</button><span id="pos"></span><button id="next" type="button" aria-label="Nächstes Ergebnis">›</button></span></div>
      <div class="kick">Flurstück</div>
      <div id="pid"></div>
      <div id="pbody"></div>
      <button id="site" type="button">Auf 1sensedata.com öffnen ↗</button>
    </div>
  </div>
  <div id="note" hidden></div>
</div>
<footer><div id="cov"></div><div id="credits"></div></footer>
<script>${MAP_APP_JS.replace(/<\/script/gi, "<\\/script")}</script>
</body>
</html>`;
}

interface Envelope { ok?: boolean; warnings?: unknown; coverage_note?: string; error?: unknown; data?: Record<string, unknown> }

/**
 * What the view needs from a search result, compact: the full result goes
 * to the model as text; the view gets only list/map fields (keeps the whole
 * tool result well under Claude's ~150k-character hydration limit).
 */
export function mapViewData(body: unknown): Record<string, unknown> {
  const env = (body && typeof body === "object" ? body : {}) as Envelope;
  if (env.ok === false || !env.data) return { ok: false, error: env.error ?? null, coverage_note: env.coverage_note ?? null };
  const warnings = (env as { warnings?: unknown }).warnings;
  const d = env.data as {
    count?: number; map_url?: string | null; credits?: unknown;
    parcels?: {
      id: string; size_m2: number | null; municipality: string | null; gemarkung: string | null; flur?: string | null;
      asset_class?: string | null; brw_eur_m2?: number | null; est_land_value_eur: number | null;
      buildings?: { count: number } | null; siting?: { substations?: { nearest_km?: Record<string, number | null> } | null } | null;
      centroid: { lat: number; lng: number } | null; map_link: string | null; distance_km?: number;
    }[];
  };
  return {
    ok: true,
    warnings: Array.isArray(warnings) ? warnings : [],
    coverage_note: env.coverage_note ?? null,
    data: {
      count: d.count ?? d.parcels?.length ?? 0,
      tiles: PARCELS_TILESET,
      map_url: d.map_url ?? null,
      credits: d.credits ?? [],
      parcels: (d.parcels ?? []).map((p) => ({
        id: p.id,
        size_m2: p.size_m2,
        municipality: p.municipality,
        gemarkung: p.gemarkung,
        flur: p.flur ?? null,
        asset_class: p.asset_class ?? null,
        brw_eur_m2: p.brw_eur_m2 ?? null,
        est_land_value_eur: p.est_land_value_eur,
        bldg_count: p.buildings?.count ?? null,
        sub110_km: p.siting?.substations?.nearest_km?.["110kv"] ?? null,
        distance_km: p.distance_km ?? null,
        centroid: p.centroid,
        map_link: p.map_link,
      })),
    },
  };
}

/** FNV-1a 32-bit, hex: a short content fingerprint. */
function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * The view's address carries a fingerprint of its content: hosts may cache
 * a view by URI, so every changed build gets a new one and is fetched fresh.
 */
export const MAP_APP_URI = `ui://1sense/map-${fingerprint(mapAppHtml())}.html`;

/** Tool `_meta`: current key plus the legacy flat key (removed before GA). */
export const MAP_APP_TOOL_META = {
  ui: { resourceUri: MAP_APP_URI },
  "ui/resourceUri": MAP_APP_URI,
};
