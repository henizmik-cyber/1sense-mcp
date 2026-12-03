/**
 * Print view: /map/print?p=<parcel id> or /map/print?s=<result set id>.
 *
 * An A4 page for the browser's "Save as PDF": map extract with the parcel(s),
 * key facts, scale bar, north arrow, date and full attribution. It is a 1Sense
 * summary of open data and must never pass for an official cadastre extract
 * (amtlicher Auszug / Flurkarte): own branding, a visible "Kein amtlicher
 * Auszug" banner, no official header, seal or form layout.
 */
import { PARCELS_TILESET } from "./lib/tilesets.js";
import { i18nHead } from "./lib/i18n-client.js";
import { creditTextByPrefix } from "./sources-page.js";

export function printPage(): string {
  const credits = JSON.stringify(creditTextByPrefix()).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
${i18nHead()}
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>1Sense – Druckansicht</title>
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.css">
<style>
@page { size: A4 portrait; margin: 12mm; }
:root { --ink: #1f2322; --muted: #5c625f; --accent: #C05B2E; --line: #d9d4ca; }
* { box-sizing: border-box; }
html, body { margin: 0; background: #eceae4; color: var(--ink);
  font: 10.5pt/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; }
.bar { position: sticky; top: 0; z-index: 5; display: flex; gap: 10px; align-items: center; justify-content: center;
  padding: 10px 16px; background: #1f2322; color: #fff; font-size: 13px; }
.bar button { font: 600 13px inherit; background: var(--accent); color: #fff; border: 0; border-radius: 6px;
  padding: 7px 14px; cursor: pointer; }
.bar button:disabled { opacity: 0.5; }
.sheet { width: 186mm; min-height: 273mm; margin: 16px auto; background: #fff; padding: 0;
  box-shadow: 0 2px 14px rgba(0,0,0,0.12); }
.inner { padding: 10mm; }
header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid var(--accent);
  padding-bottom: 3mm; }
.brand { font-weight: 700; font-size: 17pt; letter-spacing: -0.01em; }
.brand small { display: block; font-weight: 400; font-size: 9pt; color: var(--muted); letter-spacing: 0; }
.meta { text-align: right; font-size: 9pt; color: var(--muted); }
.notice { margin: 4mm 0; border: 1.5px solid var(--accent); color: #7a3a1c; border-radius: 4px;
  padding: 2.5mm 3mm; font-size: 9.5pt; font-weight: 600; }
.notice span { font-weight: 400; color: var(--ink); }
.mapwrap { position: relative; width: 100%; height: 118mm; border: 1px solid var(--line); overflow: hidden; }
#map, #mapimg { position: absolute; inset: 0; width: 100%; height: 100%; }
#mapimg { display: none; object-fit: cover; }
.north { position: absolute; right: 3mm; top: 3mm; width: 9mm; height: 13mm; background: rgba(255,255,255,0.9);
  border-radius: 3px; display: flex; flex-direction: column; align-items: center; justify-content: center;
  font-weight: 700; font-size: 8pt; }
.scale { position: absolute; left: 3mm; bottom: 3mm; background: rgba(255,255,255,0.9); padding: 1mm 2mm;
  font-size: 8pt; border-radius: 2px; }
.scale i { display: block; height: 1.6mm; border: 1.2px solid var(--ink); border-top: 0; margin-top: 0.6mm; }
.basemap { position: absolute; right: 2mm; bottom: 2mm; font-size: 6.5pt; background: rgba(255,255,255,0.85);
  padding: 0.5mm 1.5mm; border-radius: 2px; }
h2 { font-size: 11.5pt; margin: 5mm 0 2mm; }
table { width: 100%; border-collapse: collapse; font-size: 9.5pt; }
th, td { text-align: left; padding: 1.3mm 2mm; border-bottom: 1px solid var(--line); vertical-align: top; }
th { color: var(--muted); font-weight: 600; width: 38%; }
table.list th { width: auto; }
table.list td.num, table.list th.num { text-align: right; white-space: nowrap; }
.foot { margin-top: 5mm; font-size: 7.5pt; color: var(--muted); line-height: 1.35; }
.foot p { margin: 0 0 1.5mm; }
.err { padding: 20mm 10mm; text-align: center; color: var(--muted); }
.maplibregl-ctrl-attrib { display: none !important; }
@media print {
  html, body { background: #fff; }
  .bar { display: none; }
  .sheet { margin: 0; box-shadow: none; width: auto; min-height: 0; }
  .inner { padding: 0; }
  #map { display: none; }
  #mapimg { display: block; }
  tr { break-inside: avoid; }
}
</style>
</head>
<body>
<div class="bar"><span id="barMsg">Karte wird geladen …</span><button id="printBtn" type="button" disabled>Drucken / als PDF speichern</button></div>
<div class="sheet"><div class="inner" id="inner">
  <header>
    <div class="brand">1Sense<small>Flurstücksübersicht aus offenen Daten</small></div>
    <div class="meta" id="meta"></div>
  </header>
  <div class="notice">Kein amtlicher Auszug aus dem Liegenschaftskataster.
    <span>Zusammenstellung offener Geodaten durch 1Sense, ohne Gewähr. Für rechtsverbindliche Angaben gilt allein der amtliche Nachweis des zuständigen Katasteramts.</span></div>
  <div class="mapwrap">
    <div id="map"></div><img id="mapimg" alt="Kartenausschnitt">
    <div class="north" aria-label="Norden"><svg width="14" height="22" viewBox="0 0 14 22" aria-hidden="true"><path d="M7 0 L13 20 L7 15 L1 20 Z" fill="#1f2322"/></svg>N</div>
    <div class="scale" id="scale"></div>
    <div class="basemap">Hintergrund: © OpenStreetMap-Mitwirkende, OpenFreeMap</div>
  </div>
  <div id="content"></div>
  <div class="foot" id="foot"></div>
</div></div>
<script src="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js"></script>
<script src="https://unpkg.com/pmtiles@3.2.0/dist/pmtiles.js"></script>
<script>
(function () {
  var CREDITS = ${credits};
  var q = new URL(location.href).searchParams;
  var pid = q.get("p"), sid = q.get("s");
  var content = document.getElementById("content"), barMsg = document.getElementById("barMsg"),
      printBtn = document.getElementById("printBtn");
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
  function nf(v, d) { return Number(v).toLocaleString(LOC, { maximumFractionDigits: d || 0 }); }
  function area(v) { return v === null || v === undefined ? "–" : v >= 10000 ? nf(v / 10000, 2) + " ha" : nf(v) + " m²"; }
  function eur(v) { return v === null || v === undefined ? "–" : nf(v) + " €"; }
  function strip0(s) { return String(s || "").replace(/^0+(?=\\d)/, ""); }
  var now = new Date();
  document.getElementById("meta").innerHTML = "Erstellt am " + now.toLocaleDateString(LOC) + "<br>1sensedata.com/map";
  printBtn.addEventListener("click", function () { window.print(); });
  function fail(msg) { content.innerHTML = '<div class="err">' + esc(msg) + "</div>"; barMsg.textContent = msg; }
  function foot(prefixes, extra) {
    var lines = Object.keys(prefixes).sort().map(function (p) { return CREDITS[p]; }).filter(Boolean);
    document.getElementById("foot").innerHTML =
      "<p><b>Quellen:</b> " + lines.map(esc).join(" · ") + ". Kartenhintergrund © OpenStreetMap-Mitwirkende (ODbL), OpenFreeMap. Alle Quellen: 1sensedata.com/map/quellen.</p>" +
      "<p>Bodenwert = Fläche × Bodenrichtwert, eine Schätzung, kein Kaufpreis. Tatsächliche Nutzung und Gebäude sind abgeleitete Angaben, kein Planungsrecht. " +
      "Diese Übersicht enthält keine Eigentümerangaben.</p>" + (extra || "");
  }

  var map, outlineIds = [];
  function makeMap(bounds, pts) {
    var protocol = new pmtiles.Protocol();
    maplibregl.addProtocol("pmtiles", protocol.tile);
    return fetch("https://tiles.openfreemap.org/styles/positron").then(function (r) { return r.json(); }).then(function (style) {
      map = new maplibregl.Map({ container: "map", style: style, bounds: bounds,
        fitBoundsOptions: { padding: 40, maxZoom: 18 }, attributionControl: false, interactive: false,
        preserveDrawingBuffer: true, fadeDuration: 0 });
      map.on("load", function () {
        map.addSource("parcels", { type: "vector", url: "pmtiles://" + location.origin + "/map/tiles/${PARCELS_TILESET}" });
        map.addLayer({ id: "pl", type: "line", source: "parcels", "source-layer": "parcels", minzoom: 14,
          paint: { "line-color": "#8a8f8c", "line-width": 0.6 } });
        map.addLayer({ id: "hf", type: "fill", source: "parcels", "source-layer": "parcels",
          filter: ["in", ["get", "id"], ["literal", outlineIds]], paint: { "fill-color": "#C05B2E", "fill-opacity": 0.25 } });
        map.addLayer({ id: "hl", type: "line", source: "parcels", "source-layer": "parcels",
          filter: ["in", ["get", "id"], ["literal", outlineIds]], paint: { "line-color": "#C05B2E", "line-width": 2.2 } });
        if (pts && pts.length) {
          map.addSource("pts", { type: "geojson", data: { type: "FeatureCollection", features: pts } });
          map.addLayer({ id: "dots", type: "circle", source: "pts", paint: { "circle-color": "#C05B2E",
            "circle-radius": 8, "circle-stroke-color": "#fff", "circle-stroke-width": 1.5 } });
          map.addLayer({ id: "rank", type: "symbol", source: "pts", layout: { "text-field": ["to-string", ["get", "rank"]],
            "text-size": 9, "text-font": ["Noto Sans Bold"], "text-allow-overlap": true }, paint: { "text-color": "#fff" } });
        }
        map.once("idle", function () { setTimeout(finish, 300); });
      });
    });
  }
  function finish() {
    // A still image prints reliably (WebGL canvases often print blank).
    try { document.getElementById("mapimg").src = map.getCanvas().toDataURL("image/png"); } catch (e) { /* screen only */ }
    var y = map.getCenter().lat, z = map.getZoom();
    var mPerPx = 156543.03392 * Math.cos(y * Math.PI / 180) / Math.pow(2, z);
    var maxM = mPerPx * 120, steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
    var m = steps.filter(function (s) { return s <= maxM; }).pop() || 1;
    var px = m / mPerPx, cssW = document.getElementById("map").clientWidth || 1;
    document.getElementById("scale").innerHTML = (m >= 1000 ? nf(m / 1000) + " km" : nf(m) + " m") +
      '<i style="width:' + (px / cssW * 100).toFixed(2) + '%; min-width:' + px.toFixed(0) + 'px"></i>';
    document.getElementById("scale").querySelector("i").style.width = px.toFixed(0) + "px";
    barMsg.textContent = "Bereit. Im Druckdialog „Als PDF speichern“ wählen.";
    printBtn.disabled = false;
  }

  if (pid) {
    // Login from the map (token in the #fragment), so a signed-in print is not counted.
    var tok = (/[#&]t=([^&]+)/.exec(location.hash) || [])[1];
    if (tok) history.replaceState(null, "", location.pathname + location.search);
    fetch("/map/api/parcel?id=" + encodeURIComponent(pid), tok ? { headers: { authorization: "Bearer " + decodeURIComponent(tok) } } : {})
      .then(function (r) { return r.json(); }).then(function (d) {
      if (!d || !d.ok) { fail((d && d.error && d.error.message) || "Flurstück nicht gefunden."); return; }
      var p = d.parcel, z = (d.brw_zones || [])[0];
      outlineIds = [p.id];
      var rows = [["Flurstückskennzeichen", p.id], ["Gemarkung", p.gemarkung], ["Flur / Flurstück",
        strip0(p.flur) + " / " + strip0(p.zaehler) + (p.nenner ? "/" + strip0(p.nenner) : "")],
        ["Gemeinde", p.municipality], ["Kreis", p.kreis], ["Fläche (Kataster)", area(p.area_m2)],
        ["Bodenrichtwert", z ? nf(z.brw_eur_m2, 2) + " €/m²" + (z.stand ? " (Stichtag " + z.stand + ")" : "") :
          d.brw_unavailable ? "nicht offen veröffentlicht" : "–"],
        ["Bodenwert geschätzt", eur(p.est_land_value_eur)],
        ["Gebäude (3D-Modell)", p.bldg_count === null || p.bldg_count === undefined ? "–" :
          p.bldg_count ? p.bldg_count + " · ca. " + area(p.bldg_floor_area_m2) + " Geschossfläche" : "keine"]];
      content.innerHTML = "<h2>Flurstück</h2><table>" + rows.map(function (r) {
        return "<tr><th>" + esc(r[0]) + "</th><td>" + esc(r[1] === null || r[1] === undefined ? "–" : r[1]) + "</td></tr>";
      }).join("") + "</table>";
      var pre = {}; pre[p.id.slice(0, 2)] = 1; foot(pre);
      var b = p.bbox || (p.centroid ? [p.centroid.lng - 0.002, p.centroid.lat - 0.0015, p.centroid.lng + 0.002, p.centroid.lat + 0.0015] : null);
      if (!b) { fail("Keine Lage für dieses Flurstück."); return; }
      var padLng = Math.max((b[2] - b[0]) * 0.6, 0.0012), padLat = Math.max((b[3] - b[1]) * 0.6, 0.0008);
      makeMap([[b[0] - padLng, b[1] - padLat], [b[2] + padLng, b[3] + padLat]], null);
    }).catch(function () { fail("Daten konnten nicht geladen werden."); });
  } else if (sid && /^[0-9A-Za-z]{10}$/.test(sid)) {
    fetch("/map/api/results?s=" + sid).then(function (r) { return r.json(); }).then(function (set) {
      if (!set || !set.ok) { fail("Suchergebnis nicht verfügbar."); return; }
      var rows = set.rows || [], pts = [], b = null, pre = {};
      rows.forEach(function (r, i) {
        pre[r.id.slice(0, 2)] = 1;
        if (typeof r.lat !== "number") return;
        pts.push({ type: "Feature", geometry: { type: "Point", coordinates: [r.lng, r.lat] }, properties: { rank: i + 1 } });
        b = b ? [Math.min(b[0], r.lng), Math.min(b[1], r.lat), Math.max(b[2], r.lng), Math.max(b[3], r.lat)] : [r.lng, r.lat, r.lng, r.lat];
      });
      outlineIds = rows.map(function (r) { return r.id; });
      content.innerHTML = "<h2>" + esc(rows.length + " Flurstücke · " + (set.summary || "Suche")) + "</h2>" +
        '<table class="list"><tr><th class="num">#</th><th>Flurstück</th><th>Gemeinde</th><th class="num">Fläche</th><th class="num">BRW €/m²</th><th class="num">Bodenwert geschätzt</th></tr>' +
        rows.map(function (r, i) {
          return '<tr><td class="num">' + (i + 1) + "</td><td>" + esc(r.id) + "</td><td>" + esc(r.municipality || "–") +
            '</td><td class="num">' + area(r.size_m2) + '</td><td class="num">' + (r.brw_eur_m2 ? nf(r.brw_eur_m2, 2) : "–") +
            '</td><td class="num">' + eur(r.est_land_value_eur) + "</td></tr>";
        }).join("") + "</table>";
      foot(pre, set.coverage_note ? "<p>Hinweise zur Suche: " + esc(set.coverage_note.split(" / ")[LANG === "en" && set.coverage_note.indexOf(" / ") > 0 ? 1 : 0]) + "</p>" : "");
      if (!b) { fail("Keine Lage für diese Ergebnisse."); return; }
      var pad = Math.max(b[2] - b[0], b[3] - b[1]) * 0.08 + 0.002;
      makeMap([[b[0] - pad, b[1] - pad], [b[2] + pad, b[3] + pad]], pts);
    }).catch(function () { fail("Daten konnten nicht geladen werden."); });
  } else {
    fail("Kein Flurstück oder Suchergebnis angegeben.");
  }
})();
</script>
</body>
</html>`;
}
