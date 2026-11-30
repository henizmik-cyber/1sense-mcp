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

export const MAP_APP_URI = "ui://1sense/map.html";
export const MCP_APP_MIME = "text/html;profile=mcp-app";

/** Tool `_meta`: current key plus the legacy flat key (removed before GA). */
export const MAP_APP_TOOL_META = {
  ui: { resourceUri: MAP_APP_URI },
  "ui/resourceUri": MAP_APP_URI,
};

/** Resource `_meta`: what the sandbox may load. */
export const MAP_APP_RESOURCE_META = {
  ui: {
    csp: {
      frameDomains: ["https://1sensedata.com"],
      connectDomains: [],
      resourceDomains: [],
    },
    prefersBorder: true,
  },
};

const STYLE = `
:root { --ink: #1f2322; --paper: #fbf8f5; --sand: #f4efec; --rule: rgba(31,35,34,0.14); --accent: #C05B2E;
  color-scheme: light; }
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
#stage { position: relative; height: 520px; background: var(--sand); }
body.fullscreen #stage { height: calc(100vh - 92px); }
#map { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; opacity: 0; transition: opacity .3s; }
body.live #map { opacity: 1; }
body.live #fallback { visibility: hidden; }
#fallback { position: absolute; inset: 0; display: grid; grid-template-columns: 1fr minmax(220px, 300px); }
#svg { display: flex; align-items: center; justify-content: center; padding: 12px; }
#svg svg { width: 100%; max-height: 100%; }
#svg .dot { cursor: pointer; }
#svg circle { fill: var(--accent); stroke: #fff; stroke-width: 2; }
#svg text { fill: #fff; font-size: 13px; text-anchor: middle; font-weight: 600; pointer-events: none; }
#rows { list-style: none; margin: 0; padding: 0; overflow-y: auto; background: #fff; border-left: 1px solid var(--rule); }
#rows li { display: grid; grid-template-columns: 22px 1fr auto; gap: 0 8px; padding: 8px 10px; border-bottom: 1px solid rgba(31,35,34,0.07); cursor: pointer; }
#rows li:hover { background: var(--sand); }
.rk { grid-row: span 2; width: 20px; height: 20px; border-radius: 50%; background: var(--accent); color: #fff; font-size: 10.5px; display: flex; align-items: center; justify-content: center; }
.loc { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sz { text-align: right; font-weight: 500; }
.val { grid-column: 2 / 4; text-align: right; color: rgba(31,35,34,0.6); font-size: 12px; }
#note { position: absolute; left: 12px; bottom: 12px; right: 312px; background: #fff; border: 1px solid var(--rule); border-radius: 8px; padding: 8px 10px; font-size: 12px; }
footer { padding: 7px 12px 9px; border-top: 1px solid var(--rule); font-size: 11px; color: rgba(31,35,34,0.6); }
footer a { color: inherit; }
#cov { margin-bottom: 3px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
@media (max-width: 560px) {
  #stage { height: 560px; }
  #fallback { grid-template-columns: 1fr; grid-template-rows: 40% 60%; }
  #rows { border-left: 0; border-top: 1px solid var(--rule); }
  #note { right: 12px; }
  #q { display: none; }
  #open .long { display: none; }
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
<div id="stage">
  <div id="fallback"><div id="svg"></div><ol id="rows"></ol></div>
  <iframe id="map" title="1Sense Karte mit den Suchergebnissen" allow="fullscreen" referrerpolicy="strict-origin"></iframe>
  <div id="note" hidden></div>
</div>
<footer><div id="cov"></div><div id="credits"></div></footer>
<script>${MAP_APP_JS.replace(/<\/script/gi, "<\\/script")}</script>
</body>
</html>`;
}
