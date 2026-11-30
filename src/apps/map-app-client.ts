/**
 * In-chat map view (MCP Apps) for search_parcels results. Runs in the host's
 * sandboxed iframe; bundled into src/apps/map-app-client.generated.ts by
 * scripts/build-map-app.mjs (npm run build:app).
 *
 * Shows a static overview at once (numbered dots + the result rows, no
 * external loads), then swaps in the live map from 1sensedata.com in embed
 * mode as soon as that page reports it is ready. If the host blocks the
 * nested map, the overview stays, with an honest note and the link out.
 */
import { App } from "@modelcontextprotocol/ext-apps";

const MAP_ORIGIN = "https://1sensedata.com";
const READY_TIMEOUT_MS = 15000;

interface Parcel {
  id: string;
  size_m2: number | null;
  municipality: string | null;
  gemarkung: string | null;
  est_land_value_eur: number | null;
  centroid: { lat: number; lng: number } | null;
  map_link: string | null;
}
interface Credit { land: string; credit: string; license: string; license_url: string }
interface Envelope {
  ok?: boolean;
  coverage_note?: string;
  error?: { message?: string };
  data?: { count?: number; map_url?: string | null; parcels?: Parcel[]; credits?: Credit[] };
}

const el = (id: string) => document.getElementById(id) as HTMLElement;
const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const httpsOnly = (u: unknown) => (typeof u === "string" && /^https:\/\//.test(u) ? u : null);

function fmtSize(m2: number | null): string {
  if (typeof m2 !== "number") return "–";
  return m2 >= 10000
    ? (m2 / 10000).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " ha"
    : Math.round(m2).toLocaleString("de-DE") + " m²";
}
function fmtEur(v: number | null): string {
  if (typeof v !== "number") return "";
  return v >= 1e6
    ? (v / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " Mio. €"
    : Math.round(v).toLocaleString("de-DE") + " €";
}

const app = new App(
  { name: "1Sense Karte", version: "1.0.0" },
  { availableDisplayModes: ["inline", "fullscreen"] },
  { autoResize: true },
);

let mapUrl: string | null = null;
let mapReady = false;
let readyTimer: number | undefined;

function openLink(url: string | null) {
  if (!url) return;
  app.openLink({ url }).catch(() => {
    // Host refused or does not support links: nothing else we can do here.
  });
}

function overviewSvg(parcels: Parcel[]): string {
  const pts = parcels
    .map((p, i) => ({ p, i }))
    .filter((x) => x.p.centroid && typeof x.p.centroid.lat === "number");
  if (!pts.length) return "";
  const lats = pts.map((x) => x.p.centroid!.lat);
  const lngs = pts.map((x) => x.p.centroid!.lng);
  const kx = Math.cos(((Math.min(...lats) + Math.max(...lats)) / 2) * Math.PI / 180);
  const minX = Math.min(...lngs) * kx, maxX = Math.max(...lngs) * kx;
  const minY = Math.min(...lats), maxY = Math.max(...lats);
  const W = 600, H = 300, pad = 24;
  const span = Math.max(maxX - minX, (maxY - minY) * (W / H), 0.004);
  const sx = (W - 2 * pad) / span;
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
  const dots = pts.map(({ p, i }) => {
    const x = W / 2 + (p.centroid!.lng * kx - cx) * sx;
    const y = H / 2 - (p.centroid!.lat - cy) * sx;
    return `<g class="dot" data-i="${i}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12"/>` +
      `<text x="${x.toFixed(1)}" y="${(y + 4.5).toFixed(1)}">${i + 1}</text></g>`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Lage der Treffer (vereinfachte Übersicht)">${dots}</svg>`;
}

function render(env: Envelope) {
  const d = env.data ?? {};
  const parcels = d.parcels ?? [];
  if (env.ok === false || !parcels.length) {
    el("count").textContent = "Keine Treffer";
    el("q").textContent = env.error?.message ?? env.coverage_note ?? "";
    el("stage").hidden = true;
    return;
  }
  mapUrl = httpsOnly(d.map_url);
  el("count").textContent = `${parcels.length} ${parcels.length === 1 ? "Ergebnis" : "Ergebnisse"}`;
  const open = el("open") as HTMLAnchorElement;
  open.hidden = !mapUrl;
  if (mapUrl) open.href = mapUrl;

  // Static overview first: always works, needs no network.
  el("svg").innerHTML = overviewSvg(parcels);
  el("rows").innerHTML = parcels.map((p, i) =>
    `<li data-i="${i}"><span class="rk">${i + 1}</span>` +
    `<span class="loc">${esc([p.municipality, p.gemarkung && p.gemarkung !== p.municipality ? p.gemarkung : null].filter(Boolean).join(" · ") || p.id)}</span>` +
    `<span class="sz">${esc(fmtSize(p.size_m2))}</span><span class="val">${esc(fmtEur(p.est_land_value_eur))}</span></li>`,
  ).join("");
  const pick = (i: number) => openLink(httpsOnly(parcels[i]?.map_link) ?? mapUrl);
  el("rows").onclick = (e) => {
    const li = (e.target as HTMLElement).closest("li");
    if (li) pick(Number(li.dataset.i));
  };
  el("svg").onclick = (e) => {
    const g = (e.target as Element).closest("g.dot") as SVGGElement | null;
    if (g) pick(Number(g.dataset.i));
  };

  // Honest coverage and the required credits.
  el("cov").textContent = env.coverage_note ?? "";
  const credits = d.credits ?? [];
  el("credits").innerHTML = (credits.length
    ? credits.map((c) => `${esc(c.credit)} (<a href="${esc(httpsOnly(c.license_url) ?? "#")}">${esc(c.license)}</a>)`).join(" · ") + " · "
    : "") + `<a href="${MAP_ORIGIN}/map/quellen">Quellen &amp; Lizenzen</a> · Keine Eigentümerdaten.`;

  // Then the live map, in embed mode.
  if (mapUrl && !mapReady) {
    const frame = el("map") as HTMLIFrameElement;
    const u = new URL(mapUrl);
    u.searchParams.set("embed", "1");
    frame.src = u.toString();
    window.clearTimeout(readyTimer);
    readyTimer = window.setTimeout(() => {
      if (!mapReady) {
        el("note").textContent = "Die interaktive Karte lässt sich in diesem Chat nicht laden. " +
          "Die Übersicht zeigt die Lage der Treffer; „In voller Karte öffnen“ zeigt alles auf 1sensedata.com.";
        el("note").hidden = false;
      }
    }, READY_TIMEOUT_MS);
  }
}

function parseResult(r: { structuredContent?: unknown; content?: { type: string; text?: string }[] }): Envelope {
  if (r.structuredContent && typeof r.structuredContent === "object") return r.structuredContent as Envelope;
  const text = r.content?.find((c) => c.type === "text")?.text;
  try { return text ? JSON.parse(text) : {}; } catch { return {}; }
}

// Messages from the embedded map (only from our own origin).
window.addEventListener("message", (e) => {
  if (e.origin !== MAP_ORIGIN || !e.data || typeof e.data !== "object") return;
  const m = e.data as { type?: string; url?: string };
  if (m.type === "1sense:ready") {
    mapReady = true;
    window.clearTimeout(readyTimer);
    document.body.classList.add("live");
    el("note").hidden = true;
  } else if (m.type === "1sense:open") {
    openLink(httpsOnly(m.url));
  }
});

el("open").addEventListener("click", (e) => { e.preventDefault(); openLink(mapUrl); });
el("credits").addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest("a");
  if (a) { e.preventDefault(); openLink(httpsOnly(a.getAttribute("href"))); }
});

function applyContext() {
  const ctx = app.getHostContext();
  const modes = ctx?.availableDisplayModes ?? [];
  const full = ctx?.displayMode === "fullscreen";
  document.body.classList.toggle("fullscreen", full);
  const btn = el("full");
  btn.hidden = !modes.includes("fullscreen");
  btn.textContent = full ? "Verkleinern" : "Vollbild";
  if (ctx?.theme) document.body.dataset.theme = ctx.theme;
}
el("full").addEventListener("click", async () => {
  const full = app.getHostContext()?.displayMode === "fullscreen";
  try { await app.requestDisplayMode({ mode: full ? "inline" : "fullscreen" }); } catch { /* host declined */ }
  applyContext();
});

app.ontoolresult = (r) => render(parseResult(r as never));
app.addEventListener("hostcontextchanged", () => applyContext());

app.connect().then(applyContext).catch(() => {
  el("note").textContent = "Verbindung zum Chat nicht möglich – „In voller Karte öffnen“ zeigt die Treffer auf 1sensedata.com.";
  el("note").hidden = false;
});
