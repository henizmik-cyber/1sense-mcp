/**
 * In-chat map view (MCP Apps) for search_parcels results. Runs in the host's
 * sandboxed iframe; bundled into src/apps/map-app-client.generated.ts by
 * scripts/build-map-app.mjs (npm run build:app).
 *
 * The map is drawn here (MapLibre + PMTiles from unpkg, OpenFreeMap basemap,
 * parcel tiles and facts from 1sensedata.com) — hosts such as Claude only
 * embed whole websites for verified connectors, so the view does not rely on
 * that. A static overview (numbered dots + rows, no network) shows at once
 * and stays if anything external is blocked, with an honest note.
 *
 * States, as on 1sensedata.com/map: results list ⇄ Flurstück panel
 * ("← Zurück zu N Ergebnissen", ‹ n/N ›). Single click on a row/dot shows the
 * parcel; double click or "Details" opens it.
 */
import { App } from "@modelcontextprotocol/ext-apps";

const SITE = "https://1sensedata.com";
const MAPLIBRE = "https://unpkg.com/maplibre-gl@5.6.0/dist";
const PMTILES_JS = "https://unpkg.com/pmtiles@3.2.0/dist/pmtiles.js";
const BASEMAP = "https://tiles.openfreemap.org/styles/positron";
const ACCENT = "#C05B2E";
const MAP_TIMEOUT_MS = 20000;

// Globals from the CDN scripts.
declare const maplibregl: any; // eslint-disable-line @typescript-eslint/no-explicit-any
declare const pmtiles: any; // eslint-disable-line @typescript-eslint/no-explicit-any

interface Row {
  id: string;
  size_m2: number | null;
  municipality: string | null;
  gemarkung: string | null;
  flur: string | null;
  asset_class: string | null;
  brw_eur_m2: number | null;
  est_land_value_eur: number | null;
  bldg_count: number | null;
  sub110_km: number | null;
  distance_km: number | null;
  centroid: { lat: number; lng: number } | null;
  map_link: string | null;
}
interface Credit { land: string; credit: string; license: string; license_url: string }
interface ViewData {
  ok?: boolean;
  warnings?: { code: string; text: string }[];
  coverage_note?: string | null;
  error?: { message?: string } | null;
  data?: { count?: number; map_url?: string | null; credits?: Credit[]; tiles?: string; parcels?: Row[] };
}

const el = (id: string) => document.getElementById(id) as HTMLElement;
const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const httpsOnly = (u: unknown) => (typeof u === "string" && /^https:\/\//.test(u) ? u : null);
const nf = (v: number, d = 1) => v.toLocaleString("de-DE", { maximumFractionDigits: d });
const fmtSize = (m2: number | null) =>
  typeof m2 !== "number" ? "–" : m2 >= 10000 ? nf(m2 / 10000) + " ha" : Math.round(m2).toLocaleString("de-DE") + " m²";
const fmtEur = (v: number | null) =>
  typeof v !== "number" ? "" : v >= 1e6 ? nf(v / 1e6) + " Mio. €" : Math.round(v).toLocaleString("de-DE") + " €";
const AU: Record<string, string> = {
  residential: "Wohnbaufläche", mixed: "Gemischte Nutzung", retail_services: "Handel und Dienstleistung",
  industrial: "Industrie und Gewerbe", commercial: "Industrie- und Gewerbefläche", storage: "Lager / Logistik",
  utility: "Ver- und Entsorgung", parking: "Parkplatz", square: "Platz", public: "Öffentliche Zwecke",
  farmstead: "Hofstelle", arable: "Ackerland", grassland: "Grünland", agriculture: "Landwirtschaft",
  garden: "Garten / Kleingarten", leisure: "Sport, Freizeit, Grünanlage", forest: "Wald / Gehölz",
  natural: "Heide, Moor, Unland", water: "Gewässer", road: "Straße / Weg", rail: "Bahnverkehr",
  airport: "Flugverkehr", port: "Hafen / Schiffsverkehr", cemetery: "Friedhof", extraction: "Abbau / Halde", other: "Sonstige",
};

/** Actual use and site from the parcel tile (the same attributes the website map reads). */
function actualUseFacts(id: string): string {
  let p: Record<string, unknown> | undefined;
  try {
    p = st.map?.querySourceFeatures("parcels", { sourceLayer: "parcels", filter: ["==", ["get", "id"], id] })[0]?.properties;
  } catch { p = undefined; }
  if (!p || !p.au) return "";
  const au = String(p.au), a2 = p.a2 ? String(p.a2) : "";
  let txt = (AU[au] ?? au) + (p.ap !== "" && p.ap !== undefined ? ` (${p.ap} %)` : "") + (a2 ? `, daneben ${AU[a2] ?? a2}` : "");
  let out = fact("Tatsächliche Nutzung", esc(txt));
  if (p.site) out += fact("Zusammenhängend", esc(`${p.sn} angrenzende Flurstücke gleicher Nutzung · ${fmtSize(Number(p.sa))} · Eigentümer meist verschieden`));
  return out;
}

const ASSET: Record<string, string> = {
  residential: "Wohnen", mixed: "Gemischt", commercial: "Gewerbe", special: "Sondergebiet",
  public: "Gemeinbedarf", agricultural: "Landwirtschaft", forest: "Wald", other: "Sonstige",
};
const place = (r: Row) =>
  [r.municipality, r.gemarkung && r.gemarkung !== r.municipality ? r.gemarkung : null].filter(Boolean).join(" · ") || r.id;

const app = new App(
  { name: "1Sense Karte", version: "2.0.0" },
  { availableDisplayModes: ["inline", "fullscreen"] },
  { autoResize: true },
);

const st = {
  rows: [] as Row[],
  mapUrl: null as string | null,
  tiles: "parcels_v6.pmtiles",
  active: null as string | null,
  open: null as string | null,
  map: null as any, // eslint-disable-line @typescript-eslint/no-explicit-any
};

function openLink(url: string | null) {
  if (url) app.openLink({ url }).catch(() => { /* host declined */ });
}
const NO_MAP = "Interaktive Karte in diesem Chat nicht verfügbar – Liste, Details und „In voller Karte öffnen“ funktionieren.";
function note(text: string) {
  // Shown as the overview's caption, so the no-map state reads as intended.
  const cap = document.getElementById("cap");
  if (cap && text) { cap.textContent = text; cap.classList.add("warn"); return; }
  el("note").textContent = text;
  el("note").hidden = !text;
}

// ---------- static overview (no network) ----------
function quantile(sorted: number[], q: number): number {
  const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}
/** Simplified position overview: framed on where most results are (a few
 * far-off ones are pinned to the edge), numbered for short lists, small
 * plain dots for long ones. Needs no network. */
function overviewSvg(rows: Row[]): string {
  const pts = rows.map((r, i) => ({ r, i })).filter((x) => x.r.centroid);
  if (!pts.length) return "";
  const lats = pts.map((x) => x.r.centroid!.lat).sort((a, b) => a - b);
  const lngs = pts.map((x) => x.r.centroid!.lng).sort((a, b) => a - b);
  const q = pts.length >= 10 ? 0.1 : 0;
  let minY = quantile(lats, q), maxY = quantile(lats, 1 - q), minX = quantile(lngs, q), maxX = quantile(lngs, 1 - q);
  const growY = Math.max((maxY - minY) * (q ? 0.5 : 0.1), 0.003), growX = Math.max((maxX - minX) * (q ? 0.5 : 0.1), 0.004);
  minY -= growY; maxY += growY; minX -= growX; maxX += growX;
  const kx = Math.cos(((minY + maxY) / 2) * Math.PI / 180);
  const W = 600, H = 320, pad = 22;
  const s = Math.min((W - 2 * pad) / ((maxX - minX) * kx), (H - 2 * pad) / (maxY - minY));
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const many = pts.length > 30;
  const r = many ? 6 : 12;
  const dots = pts.map(({ r: row, i }) => {
    let x = W / 2 + (row.centroid!.lng - cx) * kx * s, y = H / 2 - (row.centroid!.lat - cy) * s;
    const out = x < pad || x > W - pad || y < pad || y > H - pad;
    x = Math.min(W - pad, Math.max(pad, x)); y = Math.min(H - pad, Math.max(pad, y));
    return `<g class="dot${out ? " out" : ""}" data-id="${esc(row.id)}"><title>${i + 1}. ${esc(place(row))}${out ? " (außerhalb des Ausschnitts)" : ""}</title>` +
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>` +
      (many ? "" : `<text x="${x.toFixed(1)}" y="${(y + 4.5).toFixed(1)}">${i + 1}</text>`) + "</g>";
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Lage der Treffer (vereinfachte Übersicht)">` +
    `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" class="frame"/>${dots}</svg>` +
    '<div class="cap" id="cap">Vereinfachte Übersicht der Lage · Karte lädt …</div>';
}

// ---------- list ----------
function rowHtml(r: Row, i: number): string {
  const crit = [
    typeof r.brw_eur_m2 === "number" ? r.brw_eur_m2.toLocaleString("de-DE") + " €/m²" : null,
    r.asset_class ? ASSET[r.asset_class] ?? r.asset_class : null,
    typeof r.sub110_km === "number" ? "UW " + nf(r.sub110_km) + " km" : null,
    typeof r.distance_km === "number" ? nf(r.distance_km) + " km entfernt" : null,
  ].filter(Boolean).join(" · ");
  const on = st.active === r.id;
  return `<li class="${on ? "on" : ""}" data-id="${esc(r.id)}"><span class="rk">${i + 1}</span>` +
    `<span class="loc">${esc(place(r))}</span><span class="sz">${esc(fmtSize(r.size_m2))}</span>` +
    `<span class="sub">${esc(crit || "Flur " + (r.flur ?? "–"))}</span><span class="val">${esc(fmtEur(r.est_land_value_eur))}</span>` +
    (on ? `<button type="button" class="det" data-open="${esc(r.id)}">Details ›</button>` : "") + "</li>";
}
function renderList() {
  el("rows").innerHTML = st.rows.map(rowHtml).join("");
  const on = el("rows").querySelector("li.on");
  if (on) on.scrollIntoView({ block: "nearest" });
}

// ---------- map ----------
function loadScript(src: string): Promise<void> {
  return new Promise((ok, bad) => {
    const s = document.createElement("script");
    s.src = src; s.async = true; s.onload = () => ok(); s.onerror = () => bad(new Error(src));
    document.head.appendChild(s);
  });
}
function loadCss(href: string) {
  const l = document.createElement("link");
  l.rel = "stylesheet"; l.href = href; document.head.appendChild(l);
}
function bounds(rows: Row[]) {
  const pts = rows.filter((r) => r.centroid).map((r) => r.centroid!);
  if (!pts.length) return null;
  const b = [Math.min(...pts.map((p) => p.lng)), Math.min(...pts.map((p) => p.lat)), Math.max(...pts.map((p) => p.lng)), Math.max(...pts.map((p) => p.lat))];
  if (b[0] === b[2]) { b[0] -= 0.003; b[2] += 0.003; b[1] -= 0.002; b[3] += 0.002; }
  return [[b[0], b[1]], [b[2], b[3]]];
}
function sidePad() {
  const wide = window.innerWidth >= 560;
  return { top: 40, bottom: wide ? 40 : Math.round(el("side").getBoundingClientRect().height) + 30, left: 40, right: wide ? 330 : 40 };
}

async function startMap() {
  const timer = window.setTimeout(() => {
    if (!document.body.classList.contains("live")) {
      // No half-started map over the overview: drop it entirely.
      try { st.map?.remove?.(); } catch { /* already gone */ }
      st.map = null;
      el("map").innerHTML = "";
      note(NO_MAP);
    }
  }, MAP_TIMEOUT_MS);
  try {
    loadCss(`${MAPLIBRE}/maplibre-gl.css`);
    // The regular build starts its web worker from a blob URL (workers
    // cannot load from another origin); the host CSP must allow blob workers.
    await loadScript(`${MAPLIBRE}/maplibre-gl.js`);
    await loadScript(PMTILES_JS);
    const protocol = new pmtiles.Protocol();
    maplibregl.addProtocol("pmtiles", protocol.tile);
    const b = bounds(st.rows);
    const map = new maplibregl.Map({
      container: "map", style: BASEMAP, attributionControl: { compact: true },
      ...(b ? { bounds: b, fitBoundsOptions: { padding: sidePad(), maxZoom: 16 } } : { center: [10.4, 51.2], zoom: 5 }),
    });
    st.map = map;
    map.once("load", () => map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-left"));
    map.on("error", (e: { error?: Error }) => console.warn("map", e.error?.message));
    map.on("load", () => {
      window.clearTimeout(timer);
      addLayers(map);
      document.body.classList.add("live");
    });
  } catch (e) {
    window.clearTimeout(timer);
    console.warn("map unavailable", e);
    note(NO_MAP);
  }
}

function addLayers(map: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const ids = st.rows.map((r) => r.id);
  map.addSource("parcels", {
    type: "vector", url: `pmtiles://${SITE}/map/tiles/${st.tiles}`, promoteId: "id",
    attribution: "Flurstücke: ALKIS © GeoBasis-DE / Vermessungsverwaltungen der Länder",
  });
  map.addLayer({ id: "parcel-line", type: "line", source: "parcels", "source-layer": "parcels", minzoom: 14,
    paint: { "line-color": "#8a7f78", "line-width": 0.5, "line-opacity": 0.6 } });
  map.addLayer({ id: "hit-fill", type: "fill", source: "parcels", "source-layer": "parcels",
    filter: ["in", ["get", "id"], ["literal", ids]], paint: { "fill-color": ACCENT, "fill-opacity": 0.25 } });
  map.addLayer({ id: "hit-line", type: "line", source: "parcels", "source-layer": "parcels",
    filter: ["in", ["get", "id"], ["literal", ids]], paint: { "line-color": ACCENT, "line-width": 1.6 } });
  map.addLayer({ id: "sel-line", type: "line", source: "parcels", "source-layer": "parcels",
    filter: ["==", ["get", "id"], ""], paint: { "line-color": "#1f2322", "line-width": 2.6 } });
  map.addSource("dots", {
    type: "geojson", promoteId: "id",
    data: { type: "FeatureCollection", features: st.rows.filter((r) => r.centroid).map((r) => ({
      type: "Feature", geometry: { type: "Point", coordinates: [r.centroid!.lng, r.centroid!.lat] },
      properties: { id: r.id, rank: st.rows.indexOf(r) + 1 } })) },
  });
  map.addLayer({ id: "dots", type: "circle", source: "dots", paint: {
    "circle-color": ACCENT, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5,
    "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, ["case", ["boolean", ["feature-state", "hl"], false], 7, 5],
      12, ["case", ["boolean", ["feature-state", "hl"], false], 11, 8], 16, ["case", ["boolean", ["feature-state", "hl"], false], 13, 10]],
    "circle-opacity": ["interpolate", ["linear"], ["zoom"], 14, 1, 16.5, 0.4] } });
  map.addLayer({ id: "dot-rank", type: "symbol", source: "dots", layout: {
    "text-field": ["to-string", ["get", "rank"]], "text-size": 10, "text-font": ["Noto Sans Bold"], "text-allow-overlap": true },
    paint: { "text-color": "#fff" } });
  map.on("click", "dots", (e: any) => { const id = e.features?.[0]?.properties?.id; if (id) select(id, false); }); // eslint-disable-line @typescript-eslint/no-explicit-any
  map.on("dblclick", "dots", (e: any) => { e.preventDefault(); const id = e.features?.[0]?.properties?.id; if (id) select(id, true); }); // eslint-disable-line @typescript-eslint/no-explicit-any
  map.on("click", "hit-fill", (e: any) => { const id = e.features?.[0]?.properties?.id; if (id) select(id, false); }); // eslint-disable-line @typescript-eslint/no-explicit-any
  map.on("dblclick", "hit-fill", (e: any) => { e.preventDefault(); const id = e.features?.[0]?.properties?.id; if (id) select(id, true); }); // eslint-disable-line @typescript-eslint/no-explicit-any
  for (const l of ["dots", "hit-fill"]) {
    map.on("mouseenter", l, () => { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", l, () => { map.getCanvas().style.cursor = ""; });
  }
}

let hl: string | null = null;
function highlight(id: string | null) {
  if (!st.map?.getSource?.("dots")) return;
  if (hl) st.map.setFeatureState({ source: "dots", id: hl }, { hl: false });
  hl = id;
  if (id) st.map.setFeatureState({ source: "dots", id }, { hl: true });
}

/** Show a result on the map; open = also show its facts. */
function select(id: string, open: boolean) {
  const r = st.rows.find((x) => x.id === id);
  if (!r) return;
  st.active = id;
  if (st.map && r.centroid) {
    const side = Math.sqrt(r.size_m2 || 1000);
    const z = Math.max(13, Math.min(17.5, 18 - Math.log2(side / 40)));
    const wide = window.innerWidth >= 560;
    st.map.flyTo({ center: [r.centroid.lng, r.centroid.lat], zoom: z, duration: 800, offset: [wide ? -150 : 0, wide ? 0 : -100] });
    if (st.map.getLayer("sel-line")) st.map.setFilter("sel-line", ["==", ["get", "id"], id]);
  }
  if (open) openPanel(id); else if (st.open) openPanel(id); else renderList();
}

// ---------- Flurstück panel ----------
function fact(label: string, value: string | null) {
  return value ? `<div class="f"><span>${esc(label)}</span><b>${value}</b></div>` : "";
}
async function openPanel(id: string) {
  st.open = id;
  st.active = id;
  const i = st.rows.findIndex((r) => r.id === id);
  const r = st.rows[i];
  document.body.classList.add("panel");
  el("pos").textContent = `${i + 1} / ${st.rows.length}`;
  (el("prev") as HTMLButtonElement).disabled = i <= 0;
  (el("next") as HTMLButtonElement).disabled = i >= st.rows.length - 1;
  el("back").textContent = `← Zurück zu ${st.rows.length} Ergebnissen`;
  el("pid").textContent = id.replace(/^(\d{2})(\d{4})(\d{3})(\d{5})/, "$1 $2 $3 $4");
  el("pbody").innerHTML = '<div class="load">Lade Daten …</div>';
  let d: any = null; // eslint-disable-line @typescript-eslint/no-explicit-any
  try {
    const res = await fetch(`${SITE}/map/api/parcel?id=${encodeURIComponent(id)}`);
    d = await res.json();
  } catch { /* shown below */ }
  if (st.open !== id) return;
  if (!d || d.ok !== true) {
    // Facts unreachable from this chat: what the search returned is still true.
    el("pbody").innerHTML = '<div class="facts">' + fact("Fläche", esc(fmtSize(r.size_m2))) +
      fact("Lage", esc(place(r))) + fact("Bodenwert geschätzt", esc(fmtEur(r.est_land_value_eur))) +
      '</div><p class="small">Weitere Daten lassen sich in diesem Chat nicht laden – „Auf 1sensedata.com öffnen“ zeigt sie.</p>';
    return;
  }
  const p = d.parcel ?? {};
  const z = (d.brw_zones ?? [])[0];
  const sub = d.siting?.substations?.nearest_km;
  const c = d.siting?.constraints_pct;
  const km = (v: number | null | undefined) => (typeof v === "number" ? nf(v) + " km" : "–");
  el("pbody").innerHTML = '<div class="facts">' +
    fact("Fläche", esc(fmtSize(p.area_m2))) +
    fact("Gemeinde", p.municipality ? esc(p.municipality) : null) +
    fact("Gemarkung", p.gemarkung ? esc(p.gemarkung) : null) +
    fact("Flur / Flurstück", esc(`${p.flur ?? "–"} / ${String(p.zaehler ?? "").replace(/^0+(?=\d)/, "")}${p.nenner ? "/" + String(p.nenner).replace(/^0+(?=\d)/, "") : ""}`)) +
    fact("Bodenrichtwert", z ? esc(z.brw_eur_m2.toLocaleString("de-DE") + " €/m²" + (z.stand ? " (" + z.stand + ")" : "")) :
      d.brw_unavailable ? "nicht offen veröffentlicht" : null) +
    fact("Nutzung (BRW-Zone)", p.asset_class ? esc(ASSET[p.asset_class] ?? p.asset_class) : null) +
    actualUseFacts(p.id ?? id) +
    fact("Bodenwert geschätzt", p.est_land_value_eur ? esc(fmtEur(p.est_land_value_eur)) : null) +
    fact("Gebäude (3D)", typeof p.bldg_count === "number" ? esc(p.bldg_count ? `${p.bldg_count} · ca. ${fmtSize(p.bldg_floor_area_m2)} Geschossfläche` : "keine") : null) +
    (sub ? fact("Umspannwerk ≥ 110 / 220 / 380 kV", esc(`${km(sub["110kv"])} · ${km(sub["220kv"])} · ${km(sub["380kv"])}`)) : "") +
    (c ? fact("Schutzgebiete / Hochwasser", esc(`${Math.max(c.protected, c.natura2000)} % · ${c.flood} %`)) : "") +
    "</div>" +
    (sub ? '<p class="small">Freie Netzanschlusskapazität ist nicht öffentlich. Bodenwert = Fläche × Bodenrichtwert, kein Kaufpreis.</p>'
         : '<p class="small">Bodenwert = Fläche × Bodenrichtwert, kein Kaufpreis.</p>') +
    '<div class="lock"><b>Wem gehört dieses Grundstück?</b><p>Die Eigentümerkette – vom Flurstück bis zur Gesellschaft, die dahintersteht – ist Teil des Early Access.</p>' +
    '<button type="button" id="ea">Early Access anfordern</button></div>';
  el("ea").onclick = () => openLink(`${SITE}/access`);
}
function closePanel() {
  st.open = null;
  document.body.classList.remove("panel");
  renderList();
}

// ---------- render a result ----------
function render(v: ViewData) {
  const d = v.data ?? {};
  st.rows = d.parcels ?? [];
  if (v.ok === false || !st.rows.length) {
    el("count").textContent = "Keine Treffer";
    el("q").textContent = v.error?.message ?? v.coverage_note ?? "";
    el("stage").hidden = true;
    return;
  }
  st.mapUrl = httpsOnly(d.map_url);
  if (d.tiles && /^[a-z_]+_v\d+\.pmtiles$/.test(d.tiles)) st.tiles = d.tiles;
  el("count").textContent = `${st.rows.length} ${st.rows.length === 1 ? "Ergebnis" : "Ergebnisse"}`;
  const open = el("open") as HTMLAnchorElement;
  open.hidden = !st.mapUrl;
  if (st.mapUrl) open.href = st.mapUrl;
  el("svg").innerHTML = overviewSvg(st.rows);
  renderList();
  // Caveats that change what the results mean, shown to the person directly
  // (German part; the full German/English text on hover).
  const warns = (v.warnings ?? []).filter((w) => w && typeof w.text === "string");
  el("warn").innerHTML = warns.map((w) =>
    `<p title="${esc(w.text)}">${esc(w.text.split(" / ")[0])}</p>`).join("");
  el("warn").hidden = !warns.length;
  el("cov").textContent = v.coverage_note ?? "";
  const credits = d.credits ?? [];
  el("credits").innerHTML = (credits.length
    ? credits.map((c) => `${esc(c.credit)} (<a href="${esc(httpsOnly(c.license_url) ?? "#")}">${esc(c.license)}</a>)`).join(" · ") + " · " : "") +
    `Grundkarte © OpenMapTiles, © OpenStreetMap-Mitwirkende · <a href="${SITE}/map/quellen">Quellen &amp; Lizenzen</a> · Keine Eigentümerdaten.`;
  if (!st.map) startMap();
}

const VIEW_META_KEY = "com.1sensedata/map-view";

/** Compact view data from _meta (preferred), else structuredContent, else
 * the full result text normalised here (hosts that pass no _meta). */
function parseResult(r: { _meta?: Record<string, unknown>; structuredContent?: unknown; content?: { type: string; text?: string }[] }): ViewData {
  const meta = r._meta?.[VIEW_META_KEY];
  if (meta && typeof meta === "object") return meta as ViewData;
  if (r.structuredContent && typeof r.structuredContent === "object") return r.structuredContent as ViewData;
  const text = r.content?.find((c) => c.type === "text")?.text;
  let full: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  try { full = text ? JSON.parse(text) : {}; } catch { return {}; }
  const ps = full?.data?.parcels;
  if (Array.isArray(ps)) {
    full.data.parcels = ps.map((p: any) => ({ // eslint-disable-line @typescript-eslint/no-explicit-any
      ...p,
      bldg_count: p.bldg_count ?? p.buildings?.count ?? null,
      sub110_km: p.sub110_km ?? p.siting?.substations?.nearest_km?.["110kv"] ?? null,
      distance_km: p.distance_km ?? null,
    }));
  }
  return full as ViewData;
}

// ---------- events ----------
el("rows").addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  const det = t.closest("button.det") as HTMLElement | null;
  if (det) { select(det.dataset.open!, true); return; }
  const li = t.closest("li") as HTMLElement | null;
  if (li && li.dataset.id !== st.active) select(li.dataset.id!, false);
});
el("rows").addEventListener("dblclick", (e) => {
  const li = (e.target as HTMLElement).closest("li") as HTMLElement | null;
  if (li) select(li.dataset.id!, true);
});
el("rows").addEventListener("mouseover", (e) => {
  const li = (e.target as HTMLElement).closest("li") as HTMLElement | null;
  highlight(li?.dataset.id ?? null);
});
el("svg").addEventListener("click", (e) => {
  const g = (e.target as Element).closest("g.dot") as SVGGElement | null;
  if (g) openLink(httpsOnly(st.rows.find((r) => r.id === g.dataset.id)?.map_link) ?? st.mapUrl);
});
el("back").addEventListener("click", closePanel);
el("prev").addEventListener("click", () => {
  const i = st.rows.findIndex((r) => r.id === st.open);
  if (i > 0) select(st.rows[i - 1].id, true);
});
el("next").addEventListener("click", () => {
  const i = st.rows.findIndex((r) => r.id === st.open);
  if (i >= 0 && i < st.rows.length - 1) select(st.rows[i + 1].id, true);
});
el("site").addEventListener("click", () => {
  const r = st.rows.find((x) => x.id === st.open);
  openLink(httpsOnly(r?.map_link) ?? st.mapUrl);
});
el("open").addEventListener("click", (e) => { e.preventDefault(); openLink(st.mapUrl); });
el("credits").addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest("a");
  if (a) { e.preventDefault(); openLink(httpsOnly(a.getAttribute("href"))); }
});

function applyContext() {
  const ctx = app.getHostContext();
  const full = ctx?.displayMode === "fullscreen";
  document.body.classList.toggle("fullscreen", full);
  const btn = el("full");
  btn.hidden = !(ctx?.availableDisplayModes ?? []).includes("fullscreen");
  btn.textContent = full ? "Verkleinern" : "Vollbild";
  window.setTimeout(() => st.map?.resize?.(), 50);
}
el("full").addEventListener("click", async () => {
  const full = app.getHostContext()?.displayMode === "fullscreen";
  try { await app.requestDisplayMode({ mode: full ? "inline" : "fullscreen" }); } catch { /* declined */ }
  applyContext();
});

app.ontoolresult = (r) => render(parseResult(r as never));
app.addEventListener("hostcontextchanged", () => applyContext());
app.connect().then(applyContext).catch(() => {
  note("Verbindung zum Chat nicht möglich – „In voller Karte öffnen“ zeigt die Treffer auf 1sensedata.com.");
});
