/** The /map explorer page, served on 1sensedata.com/map via a zone route in
 * wrangler.jsonc. Design matches the 1sensedata.com landing page and /access
 * (Petrona/Instrument Sans, ink-on-paper palette): full-bleed map, floating
 * white cards, right-hand parcel panel with a locked owner card that funnels
 * to /access. The basemap is OpenFreeMap Liberty, recolored client-side to
 * the sand palette; satellite combines each Land's open aerial imagery.
 *
 * The page never renders personal names — parcel facts and Bodenrichtwerte
 * only; the owner question is always the locked card.
 */

import { BAVARIA_RING } from "./lib/bavaria.js";
import { i18nHead } from "./lib/i18n-client.js";
import { ANON_PARCEL_LIMIT } from "./lib/ratelimit.js";
import { ACTUAL_USE_IN_TILES, ACTUAL_USE_NOTE, PARCELS_TILESET } from "./lib/tilesets.js";

/** Phase 4 siting UI (Stromnetz/Schutzgebiete layers, Standort filters,
 * panel section). Off until grid_v1/siting_v1 and the parcel_grid /
 * parcel_site tables are loaded, so the page never offers empty layers. */
export const SITING_LIVE = true;

/** Zoning UI (B-Plan layer + panel section). On: the bplan_v1 tileset and
 * the DB_ZONING tables are loaded (12 Länder, see docs/zoning-inventory.md). */
export const ZONING_LIVE = true;

/** clerkPk: the Clerk publishable key (public); "" hides everything account-related.
 * stripePk: Stripe publishable key (public) for the payment popup; "" sends
 * "Early Access anfordern" to the /access form instead. */
export function mapPage(clerkPk = "", stripePk = ""): string {
  const pk = /^pk_(test|live)_[A-Za-z0-9+/=_-]+$/.test(clerkPk) ? clerkPk : "";
  const spk = pk && /^pk_(test|live)_[A-Za-z0-9]+$/.test(stripePk) ? stripePk : "";
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
${i18nHead()}
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>1Sense — Karten-Explorer</title>
<meta name="description" content="Flurstücke und Bodenrichtwerte für Deutschland auf einer Karte. Wem ein Grundstück gehört, beantwortet 1Sense im Early Access.">
<link rel="canonical" href="https://1sensedata.com/map">
<link rel="stylesheet" href="https://fonts.bunny.net/css?family=petrona:400,600|instrument-sans:400,500&display=swap">
<link rel="stylesheet" href="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.css">
<!-- 360° street viewer (Photo Sphere Viewer, MIT), loaded on first use -->
<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js","@photo-sphere-viewer/core":"https://cdn.jsdelivr.net/npm/@photo-sphere-viewer/core@5.15.1/index.module.js"}}</script>
<style>
:root {
  --ink: #1f2322;
  --paper: #ffffff;
  --sand-100: #f4efec;
  --sand-400: #e1d5cd;
  --accent: #C05B2E;
  --rule: rgba(31, 35, 34, 0.2);
  --font-text: "Petrona", "Iowan Old Style", Georgia, serif;
  --font-small: "Instrument Sans", ui-sans-serif, system-ui, sans-serif;
  --shadow: 0 2px 14px rgba(31, 35, 34, 0.14);
}
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; }
body {
  color: var(--ink);
  font-family: var(--font-small);
  font-size: 15px;
  background: var(--sand-100);
  overflow: hidden;
}
#map { position: absolute; inset: 0; }
a { color: inherit; }

.card {
  position: absolute;
  background: var(--paper);
  border: 1px solid rgba(31, 35, 34, 0.08);
  border-radius: 10px;
  box-shadow: var(--shadow);
  z-index: 10;
}

/* Top-left: brand */
.brand { top: 14px; left: 14px; padding: 12px 16px 11px; max-width: 250px; }
/* ---- Result list prototypes (?s=<id>&ui=a|b|c) — for choosing the layout */
.rl { position: absolute; z-index: 7; display: flex; flex-direction: column; font-size: 13px; }
.rl[hidden] { display: none; }
.rl-head { padding: 12px 14px 8px; border-bottom: 1px solid var(--rule); }
.rl-title { display: flex; align-items: baseline; gap: 8px; }
.rl-title b { color: var(--accent); font-weight: 500; font-size: 15px; }
.rl-q { color: rgba(31,35,34,0.75); font-size: 12.5px; margin-top: 2px; }
.rl-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin-top: 8px; font-size: 12px; }
.rl-tools label { display: flex; align-items: center; gap: 6px; }
.rl-tools select { font: inherit; padding: 3px 6px; border: 1px solid var(--rule); border-radius: 6px; background: #fff; }
.rl-tools button, .rl-x { border: 0; background: none; cursor: pointer; font: inherit; color: var(--ink); padding: 2px 4px; }
.rl-x { position: absolute; top: 8px; right: 8px; font-size: 18px; line-height: 1; }
.rl-cov { font-size: 11px; color: rgba(31,35,34,0.55); margin-top: 6px; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer; }
.rl-cov.open { display: block; }
.rl-rows { overflow-y: auto; flex: 1; }
.rl-row { display: grid; grid-template-columns: 22px 1fr auto; gap: 2px 10px; padding: 9px 14px; border-bottom: 1px solid rgba(31,35,34,0.07); cursor: pointer; }
.rl-row:hover, .rl-row.hl { background: var(--sand-100); }
.rl-row.on { box-shadow: inset 3px 0 0 var(--accent); background: var(--sand-100); }
.rl-rank { grid-row: span 2; width: 20px; height: 20px; border-radius: 50%; background: var(--accent); color: #fff; font-size: 10.5px; display: flex; align-items: center; justify-content: center; margin-top: 1px; }
.rl-loc { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rl-main { text-align: right; font-weight: 500; white-space: nowrap; }
.rl-sub { color: rgba(31,35,34,0.62); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rl-sub2 { color: rgba(31,35,34,0.62); font-size: 12px; text-align: right; white-space: nowrap; }
/* A: docked sidebar */
.rl-a { top: 14px; right: 14px; bottom: 14px; width: 370px; }
.rl-a.min { bottom: auto; }
.rl-a.min .rl-rows, .rl-a.min .rl-cov { display: none; }
/* B: bottom sheet — peek strip of cards, expands to a table */
.rl-b { left: 395px; right: 358px; bottom: 14px; max-height: 210px; }
.rl-b:not(.open) .rl-cov { display: none; }
.rl-b .rl-rows { display: flex; gap: 10px; overflow-x: auto; overflow-y: hidden; padding: 10px 14px 12px; }
.rl-b .rl-row { flex: 0 0 230px; border: 1px solid var(--rule); border-radius: 10px; }
.rl-b.open { max-height: 60vh; }
.rl-b.open .rl-rows { display: block; overflow-y: auto; padding: 0; }
.rl-b.open .rl-row { border: 0; border-bottom: 1px solid rgba(31,35,34,0.07); border-radius: 0; }
/* C: compact list that pops out into a table */
.rl-c { top: 14px; left: 280px; width: 320px; max-height: 420px; }
/* One sidebar, two states: in a result set the Flurstück panel opens in the
   list's place with a way back and a stepper through the set. */
@media (min-width: 1001px) {
  body.rs-mode .legend { right: 398px; }
  body.rs-mode .panel { width: 330px; }
}
body.rs-mode .panel-close { display: none; }
.rs-nav { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: -4px 0 12px; font-size: 12.5px; }
.rs-nav[hidden] { display: none; }
.rs-nav button { font: inherit; border: 0; background: none; cursor: pointer; color: var(--accent); padding: 2px 0; }
.rs-step { display: flex; align-items: center; gap: 6px; color: rgba(31,35,34,0.7); white-space: nowrap; }
.rs-step button { width: 26px; height: 26px; border: 1px solid var(--rule); border-radius: 50%; color: var(--ink); background: #fff; padding: 0; }
.rs-step button:disabled { opacity: 0.35; cursor: default; }
.rl-addr { grid-column: 2 / 4; font-size: 11.5px; color: rgba(31,35,34,0.55); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rl-addr:empty { display: none; }
.rl-open { grid-column: 2 / 4; justify-self: start; margin-top: 4px; font: inherit; font-size: 12px; padding: 3px 10px; border: 1px solid var(--accent); border-radius: 999px; background: #fff; color: var(--accent); cursor: pointer; }
.rl-hint { font-size: 11px; color: rgba(31,35,34,0.5); margin-top: 4px; }
.rl-tbl-wrap { position: fixed; inset: 40px 60px; z-index: 31; }
.rl-tbl-wrap[hidden] { display: none; }
.rl-tbl-box { position: relative; height: 100%; background: #fff; border-radius: 14px; box-shadow: var(--shadow); display: flex; flex-direction: column; overflow: hidden; }
.rl-tbl-scroll { overflow: auto; flex: 1; }
.rl-tbl { border-collapse: collapse; width: 100%; font-size: 12.5px; }
.rl-tbl th { position: sticky; top: 0; background: var(--sand-100); text-align: left; font-weight: 500; padding: 8px 10px; cursor: pointer; white-space: nowrap; }
.rl-tbl td { padding: 7px 10px; border-top: 1px solid rgba(31,35,34,0.07); white-space: nowrap; }
.rl-tbl td.num, .rl-tbl th.num { text-align: right; }
.rl-tbl tr:hover td { background: var(--sand-100); cursor: pointer; }
.rl-proto { position: absolute; z-index: 8; top: 14px; left: 50%; transform: translateX(-50%); padding: 6px 8px; font-size: 12px; display: flex; gap: 4px; align-items: center; }
.rl-proto button { font: inherit; padding: 4px 10px; border: 1px solid var(--rule); border-radius: 999px; background: #fff; cursor: pointer; }
.rl-proto button.on { background: var(--ink); color: #fff; border-color: var(--ink); }
@media (max-width: 1000px) {
  .rl-a, .rl-b, .rl-c { left: 56px; right: 0; top: auto; bottom: 0; width: auto; max-height: 42vh; border-radius: 14px 14px 0 0; }
  .rl-a.min { max-height: 120px; }
  .rl-b .rl-row { flex-basis: 200px; }
  .rl-b.open, .rl-a, .rl-c { max-height: 70vh; }
  .rl-tbl-wrap { inset: 0; }
  .rl-tbl-box { border-radius: 0; }
  .rl-proto { top: auto; bottom: calc(42vh + 8px); }
  .rl { z-index: 13; }
  body.has-rl .controls { display: none; }
}
/* Result set from a chat search (/map?s=<id>): interim header until the
   list layout is chosen. */
.rs-chip { top: 14px; left: 50%; transform: translateX(-50%); padding: 8px 10px 8px 14px; display: flex; align-items: center; gap: 10px; max-width: min(560px, calc(100vw - 600px)); font-size: 13px; z-index: 6; }
.rs-chip[hidden] { display: none; }
.rs-chip .rs-n { font-weight: 500; white-space: nowrap; color: var(--accent); }
.rs-chip .rs-q { color: rgba(31,35,34,0.75); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Left rail: one place for search, filter, saved items, layers and the account. */
.rail { position: fixed; left: 0; top: 0; bottom: 0; width: 56px; z-index: 20; background: var(--paper);
  border-right: 1px solid rgba(31,35,34,0.08); display: flex; flex-direction: column; align-items: center; padding: 10px 0; gap: 4px; }
.rail-logo { font: 700 15px var(--font-text); color: var(--accent); text-decoration: none; margin: 2px 0 10px; letter-spacing: -0.02em; }
.rail-btn { width: 48px; padding: 6px 0 5px; border: 0; border-radius: 8px; background: none; color: rgba(31,35,34,0.72);
  display: flex; flex-direction: column; align-items: center; gap: 2px; cursor: pointer; text-decoration: none; font: 500 10px var(--font-small); }
.rail-btn:hover { background: var(--sand-100); color: var(--ink); }
.rail-btn.on { color: var(--accent); background: rgba(192,91,46,0.09); }
.rail-btn[hidden] { display: none; }
.rail-gap { flex: 1; }
.map-credit { position: absolute; z-index: 5; left: 62px; bottom: 3px; font: 10px var(--font-small); color: rgba(31,35,34,0.6);
  text-decoration: none; background: rgba(255,255,255,0.7); padding: 1px 5px; border-radius: 3px; }
.map-credit:hover { color: var(--ink); text-decoration: underline; }
.basemap-btn { left: 70px; bottom: 26px; padding: 8px 14px; font: 500 13px var(--font-small); color: var(--ink); cursor: pointer; }
.layers .seg { margin: 6px 0 10px; }
.layers .chips { max-width: none; }
/* One search bar, top centre: places, addresses, parcel ids and searches in words. */
.card.brand.topbar { top: 14px; left: calc(50% + 28px); transform: translateX(-50%); width: min(600px, calc(100vw - 200px));
  max-width: none; padding: 8px 10px; }
.topbar .search { margin-top: 0; }
.topbar .search input { font-size: 14.5px; padding: 9px 12px 9px 32px; }
.topbar .search svg { top: 12px; left: 11px; }
.s-item.s-ask .s-label { color: var(--accent); font-weight: 500; }
.topbar.busy { box-shadow: 0 0 0 2px rgba(192,91,46,0.45), var(--shadow); }
.topbar.busy .search svg { animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.s-item.s-ask .s-kind { color: var(--accent); }
.card.rs-chip { top: 74px; }
.brand[hidden] { display: none; }

.card.filters, .card.side-pane { left: 70px; top: 74px; max-height: calc(100% - 160px); }
.sv { left: 70px; }
.acct-btn.primary { background: var(--accent); color: #fff; }
.acct-who { display: flex; align-items: center; gap: 10px; margin: 2px 0 6px; font-size: 13px; color: rgba(31,35,34,0.75); overflow: hidden; }
.acct-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.saved .s-note { margin-top: 14px; font-size: 11.5px; color: rgba(31,35,34,0.55); }
.saved .s-note a { color: inherit; }
.f-saved { margin: 4px 0 10px; display: flex; flex-direction: column; gap: 6px; }
.f-saved[hidden] { display: none; }
.f-save-row { display: flex; gap: 6px; }
.f-save-row input { flex: 1; min-width: 0; font: 13px var(--font-small); border: 1px solid var(--rule); border-radius: 7px; padding: 5px 8px; }
@media (max-width: 719px) {
  .rail { top: auto; right: 0; width: auto; height: 56px; flex-direction: row; justify-content: space-around; padding: 0 4px;
    border-right: 0; border-top: 1px solid rgba(31,35,34,0.08); }
  .rail-logo, .rail-gap { display: none; }
  .rail-btn { width: auto; flex: 1; }
  .card.brand.topbar { left: 14px; right: 62px; transform: none; width: auto; }
  .basemap-btn { left: 14px; bottom: 70px; }
  .map-credit { left: auto; right: 4px; bottom: 59px; font-size: 9px; }
  .legend { bottom: 70px; }
  .card.side-pane, .card.filters { left: 0; right: 0; top: auto; bottom: 56px; width: 100%; max-height: 70vh; border-radius: 14px 14px 0 0; z-index: 12; }
  .sv { left: 0; }
}
.acct-btn { font: 500 12.5px var(--font-small); color: var(--ink); background: var(--sand-100); border: 0;
  border-radius: 7px; padding: 5px 10px; cursor: pointer; }
.acct-btn[hidden] { display: none; }
#acctUser { margin-left: auto; }
.saved { top: 14px; left: 260px; width: 320px; max-height: calc(100vh - 120px); overflow-y: auto; padding: 14px 16px; z-index: 8; }
.saved[hidden] { display: none; }
.saved h3 { margin: 0 0 6px; font-size: 15px; }
.saved h4 { margin: 12px 0 4px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.04em; color: rgba(31,35,34,0.6); }
.saved ul { list-style: none; margin: 0; padding: 0; }
.saved li { display: flex; gap: 8px; align-items: baseline; padding: 6px 0; border-bottom: 1px solid rgba(31,35,34,0.08); font-size: 13px; }
.saved li a { flex: 1; color: var(--ink); text-decoration: none; cursor: pointer; }
.saved li a small { display: block; color: rgba(31,35,34,0.6); }
.saved li button { border: 0; background: none; cursor: pointer; color: rgba(31,35,34,0.5); font-size: 15px; }
.saved .s-empty { color: rgba(31,35,34,0.55); font-size: 12.5px; padding: 4px 0; }
.saved .s-del { margin-top: 14px; font-size: 12px; color: #9a3b1a; background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; }
.panel-save { margin-left: 12px; font-size: 12.5px; color: var(--accent); background: none; border: 0; cursor: pointer; padding: 0; }
.panel-print { display: inline-block; margin: 10px 0 2px; font-size: 12.5px; color: var(--accent); }
.rs-chip button { border: 0; background: none; cursor: pointer; font: inherit; color: var(--ink); padding: 2px 4px; white-space: nowrap; }
@media (max-width: 1000px) { .rs-chip { top: auto; bottom: 150px; max-width: calc(100vw - 28px); } }
.brand .wordmark {
  font-family: var(--font-text);
  font-size: 22px;
  font-weight: 600;
  text-decoration: none;
  line-height: 1.1;
  display: inline-block;
}
.brand .tagline { font-size: 12.5px; color: rgba(31,35,34,0.65); margin-top: 2px; }
.brand .hint {
  font-size: 12.5px;
  color: rgba(31,35,34,0.75);
  background: var(--sand-100);
  border-radius: 6px;
  padding: 6px 9px;
  margin-top: 9px;
  display: none;
}
.brand .hint.show { display: block; }
.brand { width: 250px; }
.search { position: relative; margin-top: 9px; }
.search input {
  width: 100%; box-sizing: border-box;
  font-family: var(--font-small); font-size: 13.5px; color: var(--ink);
  background: var(--sand-100); border: 1px solid transparent; border-radius: 7px;
  padding: 7px 10px 7px 29px; outline: none;
}
.search input:focus { border-color: rgba(192,91,46,0.55); background: #fff; }
.search svg { position: absolute; left: 9px; top: 9px; pointer-events: none; opacity: 0.55; }
.ask { position: relative; margin-top: 6px; display: flex; gap: 6px; }
.ask input {
  flex: 1; min-width: 0; box-sizing: border-box;
  font-family: var(--font-small); font-size: 13.5px; color: var(--ink);
  background: var(--sand-100); border: 1px solid transparent; border-radius: 7px; padding: 7px 10px; outline: none;
}
.ask input:focus { border-color: rgba(192,91,46,0.55); background: #fff; }
.ask button { font: 600 12.5px var(--font-small); color: #fff; background: #C05B2E; border: 0; border-radius: 7px;
  padding: 0 11px; cursor: pointer; }
.ask button:disabled { opacity: 0.55; cursor: default; }
.toasts { position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%); z-index: 40; display: flex;
  flex-direction: column; gap: 6px; width: min(560px, calc(100vw - 32px)); pointer-events: none; }
.toast { pointer-events: auto; background: #1f2322; color: #fff; font: 13px/1.4 var(--font-small); border-radius: 8px;
  padding: 9px 34px 9px 12px; position: relative; box-shadow: 0 4px 16px rgba(0,0,0,0.18); }
.toast.warn { background: #7a3a1c; }
.toast button { position: absolute; right: 6px; top: 4px; background: none; border: 0; color: #fff; font-size: 17px;
  cursor: pointer; opacity: 0.8; }
.s-list { list-style: none; margin: 6px 0 0; padding: 0; max-height: 46vh; overflow-y: auto; }
.s-list[hidden] { display: none; }
.s-item { padding: 6px 8px; border-radius: 6px; cursor: pointer; display: flex; gap: 8px; align-items: baseline; }
.s-item.active, .s-item:hover { background: var(--sand-100); }
.s-main { flex: 1; min-width: 0; }
.s-label { font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.s-ctx { font-size: 11.5px; color: rgba(31,35,34,0.55); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.s-kind { font-size: 10.5px; letter-spacing: 0.04em; text-transform: uppercase; color: rgba(31,35,34,0.5); flex: none; }
.s-empty, .s-foot { font-size: 11.5px; color: rgba(31,35,34,0.55); padding: 6px 8px 2px; }
.s-foot a { color: inherit; }
.radius { margin-top: 8px; }
.radius[hidden] { display: none; }
.radius .r-head { font-size: 12px; color: rgba(31,35,34,0.7); margin-bottom: 5px; display: flex; justify-content: space-between; gap: 6px; }
.radius .r-head span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.radius .r-x { border: 0; background: none; cursor: pointer; font-size: 15px; line-height: 1; color: rgba(31,35,34,0.55); padding: 0 2px; }
.radius .r-slider { display: flex; align-items: center; gap: 10px; }
.radius input[type=range] { flex: 1; min-width: 0; accent-color: #C05B2E; margin: 0; }
.radius .r-val { font-family: var(--font-small); font-size: 13px; font-variant-numeric: tabular-nums; min-width: 54px; text-align: right; }
.radius .r-note { font-size: 11px; color: rgba(31,35,34,0.55); margin-top: 3px; }
.radius .r-note[hidden] { display: none; }

/* Bottom-left: view switcher + layer chips */
.controls { bottom: 26px; left: 14px; padding: 10px 12px; display: flex; flex-direction: column; gap: 9px; }
.lang-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 4px 0 12px; font-size: 13px; }
.seg { display: inline-flex; background: var(--sand-100); border-radius: 8px; padding: 3px; }
.seg-btn {
  font-family: var(--font-small);
  font-size: 13.5px;
  border: 0;
  background: transparent;
  color: rgba(31,35,34,0.7);
  padding: 6px 14px;
  border-radius: 6px;
  cursor: pointer;
}
.seg-btn.active { background: var(--ink); color: var(--paper); }
.seg-btn:disabled { opacity: 0.35; cursor: default; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; max-width: 330px; }
.chip {
  font-family: var(--font-small);
  font-size: 12.5px;
  border: 1px solid var(--rule);
  background: var(--paper);
  color: rgba(31,35,34,0.75);
  border-radius: 999px;
  padding: 5px 12px;
  cursor: pointer;
}
.chip.active { background: var(--sand-100); border-color: var(--ink); color: var(--ink); }
.chip .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 5px; background: var(--rule); }
.chip.active .dot { background: var(--accent); }

/* Bottom-right: BRW legend */
.legend { bottom: 44px; right: 14px; padding: 11px 14px 10px; max-width: 230px; max-height: calc(100vh - 140px); overflow-y: auto; }
.legend > div + div:not([hidden]) { margin-top: 8px; }
.legend { cursor: pointer; }
.legend-ramp { display: flex; height: 8px; border-radius: 4px; overflow: hidden; width: 168px; margin-top: 2px; }
.legend-ramp span { flex: 1; }
.legend-ends { display: flex; justify-content: space-between; font-size: 11px; color: rgba(31,35,34,0.6); margin-top: 3px; width: 168px; }
.legend-more::after { content: "▾"; margin-left: 6px; font-size: 10px; color: rgba(31,35,34,0.45); }
.legend:not(.compact) .legend-more::after { content: "▴"; }
.legend:not(.compact) .legend-ramp, .legend:not(.compact) .legend-ends { display: none; }
.legend.compact { padding: 8px 12px 7px; }
.legend.compact .legend-row, .legend.compact .f-note, .legend.compact #legendRows, .legend.compact #legendGenRows,
.legend.compact #legendTnRows { display: none; }
.legend.compact .legend-title { margin-bottom: 3px; font-size: 11.5px; }
.legend-title { font-size: 12px; font-weight: 500; margin-bottom: 7px; }
.legend-row { display: flex; align-items: center; gap: 8px; font-size: 12px; color: rgba(31,35,34,0.8); margin: 3px 0; }
.legend-swatch { width: 16px; height: 11px; border-radius: 3px; border: 1px solid rgba(31,35,34,0.12); }

/* Right: parcel panel */
.panel {
  top: 14px;
  right: 14px;
  width: 330px;
  max-height: calc(100% - 28px);
  overflow-y: auto;
  padding: 18px 20px 20px;
}
.panel[hidden] { display: none; }
.panel-close {
  position: absolute;
  top: 10px; right: 12px;
  border: 0; background: transparent;
  font-size: 20px; line-height: 1;
  color: rgba(31,35,34,0.55);
  cursor: pointer;
  padding: 4px;
}
.panel-kicker { font-size: 12px; letter-spacing: 0.06em; text-transform: uppercase; color: rgba(31,35,34,0.55); }
.panel-id {
  font-family: var(--font-text);
  font-size: 21px;
  font-weight: 600;
  margin: 3px 0 14px;
  line-height: 1.25;
  overflow-wrap: anywhere;
}
.facts { margin: 0 0 4px; }
.fact { display: flex; justify-content: space-between; gap: 12px; padding: 7px 0; border-top: 1px solid rgba(31,35,34,0.09); font-size: 14px; }
.fact dt { color: rgba(31,35,34,0.6); margin: 0; }
.fact dd { margin: 0; text-align: right; font-weight: 500; }
.brw-value { font-family: var(--font-text); font-size: 19px; font-weight: 600; }
.panel-note { font-size: 11.5px; color: rgba(31,35,34,0.5); margin-top: 12px; }
.panel-loading { color: rgba(31,35,34,0.6); padding: 8px 0 4px; }
.panel-error { color: #b3261e; font-size: 13.5px; padding: 6px 0; }

/* Locked owner card */
.locked {
  margin-top: 16px;
  background: var(--sand-100);
  border: 1px solid var(--sand-400);
  border-radius: 10px;
  padding: 14px 16px 16px;
}
.locked-head { display: flex; align-items: center; gap: 8px; }
.locked-head svg { flex: 0 0 auto; }
.locked-title { font-family: var(--font-text); font-size: 17px; font-weight: 600; }
.locked p { font-size: 13.5px; line-height: 1.5; color: rgba(31,35,34,0.8); margin: 8px 0 12px; }
.gate { padding: 6px 2px 4px; }
.gate p { font-size: 13.5px; line-height: 1.5; margin: 6px 0 12px; }
.locked-cta {
  display: block;
  text-align: center;
  font-family: var(--font-text);
  font-size: 16px;
  font-weight: 600;
  color: var(--paper);
  background: var(--accent);
  border-radius: 8px;
  padding: 10px 16px;
  text-decoration: none;
}
.locked-cta:hover { opacity: 0.92; }

/* Filter card (opens from the Filter chip) */
.filters { top: 14px; left: 280px; width: 320px; max-height: calc(100% - 140px); overflow-y: auto; padding: 14px 16px 16px; }
.filters[hidden] { display: none; }
.filters h3 { font-family: var(--font-text); font-size: 18px; font-weight: 600; margin: 0 0 2px; }
.filters .sub { font-size: 12px; color: rgba(31,35,34,0.6); margin-bottom: 8px; }
.f-group { border-top: 1px solid rgba(31,35,34,0.09); padding: 9px 0 7px; }
.f-label { font-size: 12px; font-weight: 500; color: rgba(31,35,34,0.7); margin-bottom: 6px; display: flex; justify-content: space-between; }
.f-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.f-chips .chip { padding: 4px 10px; font-size: 12px; }
.f-range { display: flex; gap: 6px; align-items: center; font-size: 12px; color: rgba(31,35,34,0.6); }
.f-range input, .f-sort { width: 100%; font-family: var(--font-small); font-size: 13px; padding: 5px 7px; border: 1px solid var(--rule); border-radius: 6px; background: var(--paper); color: var(--ink); }
.f-actions { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-top: 6px; }
.f-link { border: 0; background: none; font-family: var(--font-small); font-size: 12.5px; color: rgba(31,35,34,0.65); text-decoration: underline; cursor: pointer; padding: 0; }
.chip.lock { color: rgba(31,35,34,0.55); border-style: dashed; }
.chip.lock svg { vertical-align: -1px; margin-right: 4px; }
.f-locked-msg { font-size: 12.5px; line-height: 1.45; background: var(--sand-100); border: 1px solid var(--sand-400); border-radius: 8px; padding: 9px 11px; margin-top: 8px; }
.f-locked-msg[hidden] { display: none; }
.f-locked-msg a { color: var(--accent); font-weight: 600; }
.f-results { list-style: none; margin: 4px 0 0; padding: 0; }
.f-results li { display: flex; justify-content: space-between; gap: 10px; padding: 6px 0; border-top: 1px solid rgba(31,35,34,0.07); font-size: 12.5px; cursor: pointer; }
.f-results li:hover { color: var(--accent); }
.f-results .r-main { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.f-results .r-val { font-weight: 500; white-space: nowrap; }
.f-empty { font-size: 12.5px; color: rgba(31,35,34,0.55); padding: 4px 0; }
.f-note { font-size: 11px; color: rgba(31,35,34,0.5); margin-top: 8px; line-height: 1.4; }
.chip.has-filter { border-color: var(--accent); color: var(--accent); }
@media (max-width: 719px) {
  .filters { left: 0; right: 0; top: auto; bottom: 56px; width: 100%; max-height: 70vh; border-radius: 14px 14px 0 0; z-index: 12; }
}

.street-pano { display: block; width: 100%; aspect-ratio: 4 / 3; border-radius: 8px; margin-top: 4px; background-color: var(--sand-100); background-size: 400% auto; background-repeat: repeat-x; }
.street-open { display: inline-block; margin-top: 6px; font: inherit; font-size: 12.5px; color: var(--accent); background: none; border: 0; padding: 0; cursor: pointer; text-decoration: underline; }
.street-live { position: relative; margin-top: 4px; border-radius: 8px; overflow: hidden; aspect-ratio: 4 / 3; cursor: grab; touch-action: none; }
.street-live .street-pano { position: absolute; inset: 0; margin: 0; height: 100%; aspect-ratio: auto; border-radius: 0; }
.street-live-psv { position: absolute; inset: 0; opacity: 0; transition: opacity .25s; }
.street-live-psv.on { opacity: 1; }
.street-enlarge { position: absolute; right: 6px; top: 6px; z-index: 2; width: 28px; height: 28px; display: flex; align-items: center; justify-content: center; border: 0; border-radius: 6px; background: rgba(255,255,255,0.92); color: var(--ink); cursor: pointer; box-shadow: var(--shadow); }
.street .street-pic { display: block; width: 100%; padding: 0; border: 0; background: none; cursor: zoom-in; }
/* In-page street viewer */
/* Desktop: docked left, the map (with the camera marker) and the parcel
   panel stay visible and usable. */
.sv { position: fixed; left: 14px; top: 14px; bottom: 14px; width: min(820px, calc(100vw - 440px)); z-index: 30; }
.sv[hidden] { display: none; }
/* Payment popup (Early Access / 1Sense Pro): Stripe's embedded Checkout. */
.pay { position: fixed; inset: 0; z-index: 40; background: rgba(31,35,34,0.42); display: flex;
  align-items: center; justify-content: center; padding: 20px; }
.pay[hidden] { display: none; }
.pay-card { position: relative; background: var(--paper); border-radius: 14px; box-shadow: var(--shadow);
  width: min(560px, 100%); max-height: calc(100dvh - 40px); overflow: auto; padding: 22px 22px 16px; }
.pay-card h2 { font: 600 24px var(--font-text); margin: 2px 0 2px; }
.pay-price { font: 500 15px var(--font-small); color: rgba(31,35,34,0.75); }
.pay-price b { font: 600 20px var(--font-text); color: var(--ink); }
.pay-opts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 12px 0 4px; }
.pay-opts[hidden] { display: none; }
.pay-opt { text-align: left; font: 400 12.5px var(--font-small); color: var(--ink); background: var(--paper);
  border: 1.5px solid var(--sand-400); border-radius: 10px; padding: 10px 12px; cursor: pointer; line-height: 1.35; }
.pay-opt b { display: block; font: 600 18px var(--font-text); margin: 2px 0; }
.pay-opt .pay-tag { display: inline-block; font-size: 11px; font-weight: 600; color: var(--accent); }
.pay-opt .pay-sub { color: rgba(31,35,34,0.6); }
.pay-opt.on { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent) inset; }
.pay-list { margin: 12px 0 14px; padding-left: 18px; font-size: 13.5px; line-height: 1.5; }
.pay-step { font-size: 13.5px; margin: 0 0 12px; }
.pay-step[hidden] { display: none; }
.pay-step .acct-btn { margin-top: 8px; }
.pay-checkout { min-height: 0; }
.pay-checkout.loading { min-height: 120px; background: var(--sand-100); border-radius: 10px; }
.pay-done { display: none; text-align: center; padding: 18px 6px 6px; }
.pay-card.done > :not(.pay-done):not(.panel-close) { display: none; }
.pay-card.done .pay-done { display: block; }
.pay-done .pay-check { width: 52px; height: 52px; border-radius: 50%; background: var(--accent); color: #fff;
  display: inline-flex; align-items: center; justify-content: center; margin-bottom: 10px; }
.pay-done h2 { margin-bottom: 8px; }
.pay-done p { font-size: 14px; line-height: 1.5; margin: 0 auto 10px; max-width: 420px; }
.pay-done .acct-btn { margin-top: 6px; padding: 9px 22px; font-size: 14px; }
.pay-methods { font-size: 12.5px; color: rgba(31,35,34,0.7); margin: 0 0 12px; }
.pay-note { font-size: 11.5px; color: rgba(31,35,34,0.6); margin: 12px 0 0; line-height: 1.45; }
@media (max-width: 719px) {
  .pay { padding: 0; align-items: stretch; }
  .pay-card { border-radius: 0; max-height: none; height: 100dvh; width: 100vw; }
}
.sv-box { position: relative; width: 100%; height: 100%; background: #fff; border-radius: 14px; box-shadow: var(--shadow); display: flex; flex-direction: column; overflow: hidden; }
.sv-head { display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; font-size: 14px; font-weight: 500; }
.sv-close { border: 0; background: none; font-size: 22px; line-height: 1; cursor: pointer; color: var(--ink); }
.sv-stage { position: relative; flex: 1; background: #1f2322; }
.sv-stage img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
.sv-msg { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: #f4efec; font-size: 13px; }
.sv-bar { display: flex; align-items: center; gap: 10px; padding: 8px 14px; font-size: 12.5px; }
.sv-bar button { font: inherit; padding: 6px 12px; border: 1px solid var(--rule); border-radius: 999px; background: #fff; cursor: pointer; }
.sv-bar button:disabled { opacity: 0.4; cursor: default; }
.sv-info { flex: 1; text-align: center; color: rgba(31,35,34,0.7); }
.sv-credit { padding: 0 14px 10px; font-size: 11px; color: rgba(31,35,34,0.55); }
.sv-credit a { color: inherit; }
.sv-me { width: 22px; height: 22px; }
.sv-me svg { display: block; }
@media (max-width: 1000px) {
  .sv { left: 0; top: 0; bottom: 0; width: 100vw; height: 100dvh; }
  .sv-box { border-radius: 0; box-shadow: none; }
}
.street img { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; border-radius: 8px; margin-top: 4px; background: var(--sand-100); }

/* Stromnetz: what a line / substation is (hover on desktop, tap on touch) */
.grid-pop .maplibregl-popup-content { font-family: var(--font-small); font-size: 12.5px; padding: 9px 12px 8px; border-radius: 8px; box-shadow: var(--shadow); color: #1f2322; }
.grid-pop .gp-title { font-weight: 500; margin-bottom: 4px; }
.grid-pop .gp-row { display: flex; gap: 10px; justify-content: space-between; margin: 1px 0; }
.grid-pop .gp-row span:first-child { color: rgba(31,35,34,0.6); }
.grid-pop .gp-note { font-size: 11px; color: rgba(31,35,34,0.5); margin-top: 5px; line-height: 1.35; }
.legend-line { width: 16px; height: 0; border-top: 3px solid; }
.legend-line.dash { border-top-style: dashed; }
.legend-dot { width: 9px; height: 9px; border-radius: 50%; border: 1px solid #fff; box-shadow: 0 0 0 1px rgba(31,35,34,0.25); margin: 0 4px 0 3px; }

/* MapLibre chrome in our look */
.maplibregl-ctrl-group { border-radius: 8px; box-shadow: var(--shadow); }
.maplibregl-ctrl-attrib { font-family: var(--font-small); font-size: 11px; }

/* Mobile: panel becomes a bottom sheet */
@media (max-width: 719px) {
  .brand { width: auto; right: 62px; max-width: none; }
  .brand .tagline { display: none; }
  .controls { bottom: 24px; }
  .legend { display: none !important; }
  .panel {
    top: auto;
    left: 0; right: 0; bottom: 0;
    width: 100%;
    max-height: 62vh;
    border-radius: 14px 14px 0 0;
    border-left: 0; border-right: 0; border-bottom: 0;
    padding-top: 10px;
  }
  .panel::before {
    content: "";
    display: block;
    width: 38px; height: 4px;
    border-radius: 2px;
    background: rgba(31,35,34,0.22);
    margin: 0 auto 10px;
  }
}
/* Embed mode (?embed=1): the map inside a chat (MCP Apps view on
   1sensedata.com). No site chrome; the chat view supplies header, link out
   and credits. From 560 px the results sidebar stays a sidebar. */
body.embed .brand, body.embed .topbar, body.embed .basemap-btn, body.embed .map-credit, body.embed .controls, body.embed .legend, body.embed #rsChip, body.embed #rlX, body.embed .rail { display: none !important; }
body.embed-wide .rl-a { left: auto; right: 10px; top: 10px; bottom: 10px; width: 300px; max-height: none; border-radius: 10px; }
body.embed-wide .panel { top: 10px; right: 10px; left: auto; bottom: auto; width: 280px; max-height: calc(100% - 20px);
  border: 1px solid rgba(31, 35, 34, 0.08); border-radius: 10px; padding: 14px 16px 16px; }
body.embed-wide .panel::before { display: none; }
body.embed-wide .maplibregl-ctrl-top-right { right: auto; left: 0; }
/* Phones: the rail is a bottom tab bar, sheets sit above it. */
@media (max-width: 719px) {
  .rl-a, .rl-b, .rl-c { left: 0; bottom: 56px; }
  body.has-rl .controls, body.has-rl .basemap-btn { display: none; }
}
</style>
</head>
<body>
<div id="map"></div>
<nav class="rail" id="rail" aria-label="Seitenleiste">
  <a class="rail-logo" href="https://1sensedata.com/" title="1Sense">1S</a>
  <button class="rail-btn on" type="button" data-pane="search" title="Suche"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg><span>Suche</span></button>
  <button class="rail-btn" type="button" data-pane="filter" title="Filter"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4"></path></svg><span>Filter</span></button>
  <button class="rail-btn" type="button" data-pane="saved" title="Gemerkte Flurstücke, Suchen und Filter"${pk ? "" : " hidden"}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"></path></svg><span>Gemerkt</span></button>
  <button class="rail-btn" type="button" data-pane="layers" title="Kartenebenen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 9 5-9 5-9-5z"></path><path d="m3 13 9 5 9-5"></path></svg><span>Ebenen</span></button>
  <div class="rail-gap"></div>
  <button class="rail-btn" type="button" data-pane="account" title="Konto"${pk ? "" : " hidden"}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"></circle><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"></path></svg><span>Konto</span></button>
  <a class="rail-btn" href="/map/quellen" title="Quellen &amp; Lizenzen"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 11v6M12 7.5v.5"></path></svg><span>Quellen</span></a>
</nav>

<header class="card brand topbar">
  <div class="search" role="search">
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#1f2322" stroke-width="2.2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path></svg>
    <input id="searchInput" type="search" autocomplete="off" spellcheck="false"
      placeholder="Adresse, Ort, Flurstück – oder z. B. „Parkplätze ab 1 ha in Köln“"
      aria-label="Suche: Adresse, Ort, Flurstückskennzeichen oder eine Suche in Worten"
      role="combobox" aria-expanded="false" aria-controls="searchList">
    <ul class="s-list" id="searchList" role="listbox" hidden></ul>
  </div>
  <div class="radius" id="radiusBar" hidden>
    <div class="r-head"><span id="radiusLabel">Umkreissuche</span><button class="r-x" id="radiusClear" type="button" aria-label="Umkreis entfernen">×</button></div>
    <div class="r-slider">
      <input type="range" id="radiusRange" min="0" max="1000" step="1" value="304" aria-label="Umkreis in Kilometern" aria-valuetext="5 km">
      <span class="r-val" id="radiusVal">5 km</span>
    </div>
    <div class="r-note" id="radiusNote" hidden>Über 25 km nach Entfernung sortiert.</div>
  </div>
  <div class="hint" id="zoomHint">Näher heranzoomen, um Flurstücke zu sehen und auszuwählen.</div>
</header>

<aside class="card saved side-pane layers" id="layersPanel" hidden aria-label="Ebenen">
  <button class="panel-close" id="layersClose" type="button" aria-label="Schließen">×</button>
  <h3>Ebenen</h3>
  <div class="seg" role="group" aria-label="Kartenansicht">
    <button id="btnKarte" class="seg-btn active" type="button">Karte</button>
    <button id="btnSat" class="seg-btn" type="button">Satellit</button>
  </div>
  <div class="chips">
    <button id="chipParcels" class="chip active" type="button"><span class="dot"></span>Flurstücke</button>
    <button id="chipBrw" class="chip active" type="button"><span class="dot"></span>Bodenrichtwerte</button>
    <button id="chipTn" class="chip active" type="button" hidden title="Tatsächliche Nutzung in Bayern (ALKIS) – Nutzungsflächen, keine Flurstücke"><span class="dot"></span>Nutzung</button>
    <button id="chipBplan" class="chip" type="button"${ZONING_LIVE ? "" : " hidden"}><span class="dot"></span>B-Pläne</button>
    <button id="chip3d" class="chip" type="button"><span class="dot"></span>3D</button>
    <button id="chipGrid" class="chip" type="button"${SITING_LIVE ? "" : " hidden"}><span class="dot"></span>Stromnetz</button>
    <button id="chipGen" class="chip" type="button"${SITING_LIVE ? "" : " hidden"} title="Erzeugungseinheiten ab 1 MW (Marktstammdatenregister)"><span class="dot"></span>Erzeugung</button>
    <button id="chipProt" class="chip" type="button"${SITING_LIVE ? "" : " hidden"}><span class="dot"></span>Schutzgebiete</button>
    <button id="chipFilter" class="chip" type="button" hidden>Filter</button>
  </div>
  <p class="s-note">Bodenrichtwerte färben die Flurstücke nach dem amtlichen Wert je m². Stromnetz, Erzeugung und Schutzgebiete sind Standortebenen aus offenen Quellen.</p>
</aside>
<button class="card basemap-btn" id="basemapBtn" type="button" aria-label="Kartenansicht wechseln">Satellit</button>
<a class="map-credit" id="mapCredit" href="/map/quellen">© OpenStreetMap-Mitwirkende</a>

<div class="card rl" id="rl" hidden aria-label="Suchergebnisse">
  <button class="rl-x" id="rlX" type="button" aria-label="Suchergebnis schließen">×</button>
  <div class="rl-head">
    <div class="rl-title"><b id="rlN"></b><span id="rlSrc" style="font-size:12px;color:rgba(31,35,34,0.55)"></span></div>
    <div class="rl-q" id="rlQ"></div>
    <div class="rl-tools">
      <label>Sortieren <select id="rlSort"></select></label>
      <button id="rlFit" type="button">Alle zeigen</button>
      <button id="rlMore" type="button"></button>
      <button id="rlPrint" type="button" title="Druckansicht (kein amtlicher Auszug)">Drucken</button>
      <button id="rlSave" type="button" hidden>Speichern</button>
    </div>
    <div class="rl-hint">Klick zeigt das Flurstück auf der Karte, Doppelklick öffnet die Details.</div>
    <div class="rl-cov" id="rlCov"></div>
  </div>
  <div class="rl-rows" id="rlRows"></div>
</div>
<div class="rl-tbl-wrap" id="rlTbl" hidden role="dialog" aria-label="Suchergebnisse als Tabelle">
  <div class="rl-tbl-box">
    <div class="sv-head"><span id="rlTblTitle"></span><button class="sv-close" id="rlTblX" type="button" aria-label="Schließen">×</button></div>
    <div class="rl-tbl-scroll"><table class="rl-tbl" id="rlTblT"></table></div>
  </div>
</div>

<div class="toasts" id="toasts" aria-live="polite"></div>
<aside class="card saved side-pane" id="savedPanel" hidden aria-label="Gemerkt">
  <button class="panel-close" id="savedClose" type="button" aria-label="Schließen">×</button>
  <h3>Gemerkt</h3>
  <div id="savedOut"><p class="s-empty">Mit einem kostenlosen Konto merken Sie sich Flurstücke, Suchen und Filter.</p>
    <button class="acct-btn primary" id="savedSignIn" type="button">Anmelden</button></div>
  <div id="savedIn" hidden>
    <h4>Flurstücke</h4><ul id="savedParcels"></ul>
    <h4>Suchen</h4><ul id="savedSearches"></ul>
    <h4>Filter</h4><ul id="savedFilters"></ul>
  </div>
</aside>
<aside class="card saved side-pane" id="accountPanel" hidden aria-label="Konto">
  <button class="panel-close" id="accountClose" type="button" aria-label="Schließen">×</button>
  <h3>Konto</h3>
  <div class="lang-row"><span>Sprache</span><div class="seg" role="group" aria-label="Sprache">
    <button class="seg-btn" data-lang="de" type="button" translate="no">Deutsch</button><button class="seg-btn" data-lang="en" type="button" translate="no">English</button></div></div>
  <div id="acctOut"><p class="s-empty">Ein kostenloses Konto merkt sich Flurstücke, Suchen und Filter und erlaubt 30 statt 5 Suchen in Worten pro Tag.</p>
    <button class="acct-btn primary" id="acctSignIn" type="button">Anmelden</button></div>
  <div id="acctIn" hidden>
    <div class="acct-who"><div id="acctUser"></div><span id="acctEmail"></span></div>
    <div id="billingBox" hidden><h4>Abo</h4><p class="s-empty" id="billingText"></p>
      <button class="acct-btn primary" id="billingBtn" type="button"></button></div>
    <h4>Verwalten</h4>
    <div class="acct-actions"><button class="acct-btn" id="acctProfile" type="button">Anmeldung &amp; Sicherheit</button>
      <button class="acct-btn" id="acctSignOut" type="button">Abmelden</button></div>
    <button class="s-del" id="acctDelete" type="button">Konto und gespeicherte Daten löschen</button>
  </div>
  <p class="s-note">Eigentümerdaten sind nicht Teil des Kontos, sondern des <a data-pay href="https://1sensedata.com/access">Early Access</a>. Für das Abo gelten unsere <a href="/agb" target="_blank" rel="noopener">AGB</a>.</p>
</aside>
<div class="card rs-chip" id="rsChip" hidden role="status">
  <span class="rs-n" id="rsN"></span><span class="rs-q" id="rsQ"></span>
  <button id="rsFit" type="button" title="Alle Treffer zeigen">Alle zeigen</button>
  <button id="rsPrint" type="button" title="Druckansicht (kein amtlicher Auszug)">Drucken</button>
  <button id="rsClear" type="button" aria-label="Suchergebnis schließen" title="Suchergebnis schließen">×</button>
</div>

<div class="card legend compact" id="legend" role="button" tabindex="0" aria-expanded="false" title="Legende auf- oder zuklappen">
  <div id="legendBrw">
    <div class="legend-title">Bodenrichtwert (€/m²)<span class="legend-more" aria-hidden="true"></span></div>
    <div class="legend-ramp" id="legendRamp"></div>
    <div class="legend-ends"><span>&lt; 50</span><span>&gt; 2.500</span></div>
    <div id="legendRows"></div>
  </div>
  <div id="legendGrid" hidden>
    <div class="legend-title">Stromnetz (OpenStreetMap)</div>
    <div class="legend-row"><span class="legend-line" style="border-color:#7b2d8e"></span>380 kV und mehr</div>
    <div class="legend-row"><span class="legend-line" style="border-color:#c0392b"></span>220 kV</div>
    <div class="legend-row"><span class="legend-line" style="border-color:#d08a2e"></span>110 kV</div>
    <div class="legend-row"><span class="legend-line" style="border-color:#9a9a9a"></span>60 bis unter 110 kV</div>
    <div class="legend-row"><span class="legend-line" style="border-color:#1f2322"></span>Freileitung</div>
    <div class="legend-row"><span class="legend-line dash" style="border-color:#1f2322"></span>Kabel</div>
    <div class="legend-row"><span class="legend-dot" style="background:#c0392b"></span>Umspannwerk ab 110 kV (Farbe = Spannung)</div>
    <div class="f-note" style="margin-top:4px">Darüberfahren oder antippen zeigt Details. Freie Netzanschlusskapazität ist nicht öffentlich.</div>
  </div>
  <div id="legendGen" hidden>
    <div class="legend-title">Erzeugung (Marktstammdatenregister)</div>
    <div id="legendGenRows"></div>
    <div class="f-note" style="margin-top:4px">Einheiten ab 1 MW in Betrieb, Kreisgröße = Leistung. Kleinere Anlagen (z. B. Dach-Photovoltaik) sind nicht enthalten. Ab 50 MW überall, ab 10 MW ab mittlerer Zoomstufe, alle beim Heranzoomen.</div>
  </div>
  <div id="legendTn" hidden>
    <div class="legend-title">Nutzung Bayern (ALKIS)</div>
    <div id="legendTnRows"></div>
  </div>
</div>

<aside class="card filters" id="filters" hidden aria-label="Filter">
  <button class="panel-close" id="filtersClose" type="button" aria-label="Schließen">×</button>
  <h3>Filter</h3>
  <div class="sub">Markiert passende Flurstücke im Kartenausschnitt (ab Zoom 13).</div>
  <div class="f-saved" id="fSavedBar"${pk ? "" : " hidden"}>
    <select class="f-sort" id="fSavedSel" aria-label="Gespeicherte Filter"><option value="">Gespeicherte Filter …</option></select>
    <div class="f-save-row"><input id="fSaveName" maxlength="80" placeholder="Name für diesen Filter"><button class="acct-btn" id="fSaveBtn" type="button">Speichern</button></div>
  </div>
  <div class="f-group">
    <div class="f-label">Nutzung <span title="Nutzungsart der Bodenrichtwertzone, nicht die tatsächliche Nutzung">(BRW-Zone)</span></div>
    <div class="f-chips" id="fClasses">
      <button class="chip" type="button" data-u="w">Wohnen</button>
      <button class="chip" type="button" data-u="m">Gemischt</button>
      <button class="chip" type="button" data-u="g">Gewerbe</button>
      <button class="chip" type="button" data-u="s">Sondergebiet</button>
      <button class="chip" type="button" data-u="p">Gemeinbedarf</button>
      <button class="chip" type="button" data-u="a">Landwirtschaft</button>
      <button class="chip" type="button" data-u="f">Wald</button>
      <button class="chip" type="button" data-u="x">Sonstige</button>
    </div>
  </div>
  <div class="f-group"${ACTUAL_USE_IN_TILES ? "" : " hidden"}>
    <div class="f-label">Tatsächliche Nutzung <span title="Heutige Nutzung laut Liegenschaftskataster (ALKIS) – kein Planungsrecht, keine Aussage darüber, was gebaut werden darf">(Kataster)</span></div>
    <div class="f-chips" id="fActual">
      <button class="chip" type="button" data-au="residential">Wohnen</button>
      <button class="chip" type="button" data-au="mixed">Gemischt</button>
      <button class="chip" type="button" data-au="retail_services">Handel &amp; Dienstleistung</button>
      <button class="chip" type="button" data-au="industrial,commercial">Industrie &amp; Gewerbe</button>
      <button class="chip" type="button" data-au="storage">Lager &amp; Logistik</button>
      <button class="chip" type="button" data-au="parking">Parkplatz</button>
      <button class="chip" type="button" data-au="utility">Ver-/Entsorgung</button>
      <button class="chip" type="button" data-au="public">Öffentliche Zwecke</button>
      <button class="chip" type="button" data-au="farmstead">Hofstelle</button>
      <button class="chip" type="button" data-au="arable,grassland,agriculture">Landwirtschaft</button>
      <button class="chip" type="button" data-au="forest">Wald</button>
      <button class="chip" type="button" data-au="leisure,garden">Freizeit &amp; Grün</button>
      <button class="chip" type="button" data-au="road,rail,square,airport,port,water,natural,cemetery,extraction,other">Sonstige</button>
    </div>
    <div class="f-note" style="margin-top:4px">Überwiegende Nutzung des Flurstücks; „Parkplatz“ auch, wenn er ein Fünftel oder mehr einnimmt. ${ACTUAL_USE_NOTE}</div>
  </div>
  <div class="f-group">
    <div class="f-label">Fläche (m²)</div>
    <div class="f-range"><input id="fAreaMin" inputmode="numeric" placeholder="min"> – <input id="fAreaMax" inputmode="numeric" placeholder="max"></div>
  </div>
  <div class="f-group"${ACTUAL_USE_IN_TILES ? "" : " hidden"}>
    <div class="f-label">Zusammenhängend gleiche Nutzung ab (ha) <span title="Fläche des Flurstücks zusammen mit angrenzenden Flurstücken gleicher tatsächlicher Nutzung. Angrenzend heißt nicht derselbe Eigentümer.">ⓘ</span></div>
    <div class="f-range"><input id="fSiteMin" inputmode="decimal" placeholder="ha"></div>
  </div>
  <div class="f-group">
    <div class="f-label">Bodenrichtwert (€/m²)</div>
    <div class="f-range"><input id="fBrwMin" inputmode="numeric" placeholder="min"> – <input id="fBrwMax" inputmode="numeric" placeholder="max"></div>
  </div>
  <div class="f-group">
    <div class="f-label">Bodenwert geschätzt (€) <span title="Fläche × Bodenrichtwert – eine Schätzung, kein Preis">ⓘ</span></div>
    <div class="f-range"><input id="fValMin" inputmode="numeric" placeholder="min"> – <input id="fValMax" inputmode="numeric" placeholder="max"></div>
  </div>
  <div class="f-group">
    <div class="f-label">Bebauung (3D-Gebäudemodelle)</div>
    <div class="f-chips" id="fBldg">
      <button class="chip active" type="button" data-b="">Alle</button>
      <button class="chip" type="button" data-b="1">Bebaut</button>
      <button class="chip" type="button" data-b="0">Unbebaut</button>
    </div>
  </div>
  <div class="f-group"${SITING_LIVE ? "" : " hidden"}>
    <div class="f-label">Standort (Rechenzentrum) <span title="Nur Flurstücke ab 0,5 ha; Netzdaten aus OpenStreetMap">ab 0,5 ha</span></div>
    <div class="f-range">Umspannwerk ≤ <input id="fSubKm" inputmode="decimal" placeholder="km"> ab
      <select class="f-sort" id="fSubKv" style="width:auto"><option value="110">110 kV</option><option value="220">220 kV</option><option value="380">380 kV</option></select></div>
    <div class="f-chips" id="fExcl" style="margin-top:7px">
      <button class="chip" type="button" data-x="protected,natura2000">ohne Naturschutz/Natura 2000</button>
      <button class="chip" type="button" data-x="landscape_protection">ohne Landschaftsschutz</button>
      <button class="chip" type="button" data-x="water_protection">ohne Wasserschutz</button>
      <button class="chip" type="button" data-x="flood">ohne Überschwemmungsgebiet</button>
    </div>
  </div>
  <div class="f-group">
    <div class="f-label">Eigentümer <span>Early Access</span></div>
    <div class="f-chips" id="fLocked">
      <button class="chip lock" type="button"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>Eigentümertyp</button>
      <button class="chip lock" type="button"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>Objektgesellschaft (SPV)</button>
      <button class="chip lock" type="button"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>Portfoliogröße</button>
      <button class="chip lock" type="button"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>Registerstatus</button>
    </div>
    <div class="f-locked-msg" id="fLockedMsg" hidden>Eigentümerfilter – Gesellschaftsform, Objektgesellschaften, Portfolios und Registerstatus – sind Teil des Early Access. <a data-pay href="https://1sensedata.com/access">Early Access anfordern</a></div>
  </div>
  <div class="f-group">
    <div class="f-label">Sortierung im Ausschnitt</div>
    <select class="f-sort" id="fSort">
      <option value="v">Bodenwert geschätzt, absteigend</option>
      <option value="area_m2">Fläche, absteigend</option>
      <option value="b">Bodenrichtwert, absteigend</option>
      <option value="fa">Geschossfläche geschätzt, absteigend</option>
      ${SITING_LIVE ? '<option value="sub">Umspannwerk, nächstes zuerst</option>' : ""}
    </select>
    <ul class="f-results" id="fResults"></ul>
  </div>
  <div class="f-actions">
    <button class="f-link" id="fReset" type="button">Zurücksetzen</button>
    <button class="chip lock" id="fExport" type="button"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>Liste exportieren (CSV)</button>
  </div>
  <div class="f-note">Nutzung = Nutzungsart der Bodenrichtwertzone. Bodenwert = Fläche × Bodenrichtwert, kein Kaufpreis. Bebauung und Geschossfläche (3 m je Geschoss) aus LoD2-Gebäudemodellen; für Thüringen noch nicht verfügbar.${SITING_LIVE ? "" : "<!--"} Standortfilter: Umspannwerke © OpenStreetMap-Mitwirkende (ODbL); Schutzgebiete © BfN (nicht für Planungszwecke); Wasserschutz-/Überschwemmungsgebiete © WasserBLIcK/BfG und Länder. Freie Netzanschlusskapazität ist nicht öffentlich.${SITING_LIVE ? "" : "-->"}</div>
</aside>

<div class="pay" id="pay" hidden role="dialog" aria-modal="true" aria-labelledby="payTitle">
  <div class="pay-card">
    <button class="panel-close" id="payClose" type="button" aria-label="Schließen">×</button>
    <div class="panel-kicker">Early Access</div>
    <h2 id="payTitle">1Sense Pro</h2>
    <div class="pay-price" id="payPrice"></div>
    <div class="pay-opts" id="payOpts" role="radiogroup" aria-label="Abrechnung" hidden></div>
    <ul class="pay-list">
      <li>Alle Flurstücke öffnen (ohne Abo ${ANON_PARCEL_LIMIT} insgesamt)</li>
      <li>Eigentümerketten: vom Flurstück bis zur Gesellschaft, die dahintersteht</li>
      <li>Firmenportfolios und Objektgesellschaften</li>
      <li>200 statt 30 Suchen in Worten pro Tag (gilt sofort)</li>
    </ul>
    <p class="pay-step">Die Eigentümerdaten schalten wir nach der Zahlung von Hand für Ihr Konto frei und melden uns dazu per E-Mail.</p>
    <p class="pay-methods">Für Unternehmen, mit Rechnung. Zahlen per Kreditkarte, SEPA-Lastschrift, PayPal, Klarna, Apple Pay oder Google Pay – Stripe zeigt die Zahlarten, die für Ihr Konto und Gerät verfügbar sind.</p>
    <div class="pay-step" id="payStep" hidden></div>
    <div class="pay-checkout" id="payCheckout"></div>
    <div class="pay-done" id="payDone" role="status">
      <div class="pay-check"><svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg></div>
      <div class="panel-kicker">Zahlung abgeschlossen</div>
      <h2>Danke!</h2>
      <p id="payDoneWhat">Ihr Abo ist abgeschlossen.</p>
      <p>Die höheren Limits gelten, sobald Stripe die Zahlung bestätigt hat – meist nach wenigen Sekunden. Die Eigentümerdaten schalten wir von Hand für Ihr Konto frei und melden uns per E-Mail<span id="payDoneMail"></span>.</p>
      <button class="acct-btn primary" id="payDoneBtn" type="button">Zur Karte</button>
    </div>
    <p class="pay-note">Bezahlung über Stripe – die Zahlungsdaten geben Sie direkt bei Stripe ein, wir erhalten sie nicht. Abrechnung jährlich oder monatlich; verwalten lässt sich das Abo im Konto unter „Abo verwalten“. Es gelten unsere <a href="/agb" target="_blank" rel="noopener">AGB</a>. Lieber erst sprechen? <a href="https://1sensedata.com/access">Early Access ohne Abo anfragen</a>.</p>
  </div>
</div>
<div class="sv" id="sv" hidden role="dialog" aria-modal="true" aria-label="Straßenansicht">
  <div class="sv-box">
    <div class="sv-head"><span id="svTitle">Straßenansicht</span><button class="sv-close" id="svClose" type="button" aria-label="Schließen">×</button></div>
    <div class="sv-stage" id="svStage"></div>
    <div class="sv-bar">
      <button id="svPrev" type="button">‹ Zurück</button>
      <span class="sv-info" id="svInfo"></span>
      <button id="svNext" type="button">Weiter ›</button>
    </div>
    <div class="sv-credit" id="svCredit"></div>
  </div>
</div>

<aside class="card panel" id="panel" hidden aria-label="Flurstück-Details">
  <div class="rs-nav" id="rsNav" hidden>
    <button id="rsBack" type="button">← Zurück zu <span id="rsBackN"></span> Ergebnissen</button>
    <span class="rs-step" id="rsStep"><button id="rsPrev" type="button" aria-label="Vorheriges Ergebnis">‹</button><span id="rsPos"></span><button id="rsNext" type="button" aria-label="Nächstes Ergebnis">›</button></span>
  </div>
  <button class="panel-close" id="panelClose" type="button" aria-label="Schließen">×</button>
  <div class="panel-kicker" id="panelKicker">Flurstück</div>
  <h2 class="panel-id" id="panelId"></h2>
  <div id="panelBody"></div>
  <a class="panel-print" id="panelPrint" href="#" target="_blank" rel="noopener">Druckansicht / PDF</a><button class="panel-save" id="panelSave" type="button" hidden>☆ Merken</button>
  <div class="locked" id="panelLocked">
    <div class="locked-head">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#1f2322" stroke-width="2" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>
      <div class="locked-title">Wem gehört dieses Grundstück?</div>
    </div>
    <p>Die Eigentümerkette – vom Flurstück bis zur Gesellschaft, die dahintersteht – ist Teil des Early Access.</p>
    <a class="locked-cta" data-pay href="https://1sensedata.com/access">Early Access anfordern</a>
  </div>
  <div class="panel-note">Quellen: amtliche Liegenschaftskataster und Bodenrichtwerte der Länder · <a href="/map/quellen">Quellen &amp; Lizenzen</a>. Keine Eigentümerdaten auf dieser Karte.</div>
</aside>

<script src="https://unpkg.com/maplibre-gl@5.6.0/dist/maplibre-gl.js"></script>
<script src="https://unpkg.com/pmtiles@3.2.0/dist/pmtiles.js"></script>
<script>
(function () {
  "use strict";

  var INK = "#1f2322";
  var EMPTY_FC = { type: "FeatureCollection", features: [] };
  // Embed mode: shown inside a chat (MCP Apps). Links leave through the
  // host (postMessage to the chat view), and the view learns when the
  // result set is on screen.
  var EMBED = new URL(location.href).searchParams.get("embed") === "1";
  function isWide() { return EMBED ? window.innerWidth >= 560 : window.innerWidth > 1000; }
  function toHost(msg) { if (EMBED && window.parent !== window) window.parent.postMessage(msg, "*"); }
  if (EMBED) {
    document.body.classList.add("embed");
    var syncEmbedWidth = function () { document.body.classList.toggle("embed-wide", isWide()); };
    syncEmbedWidth();
    window.addEventListener("resize", syncEmbedWidth);
    // Any link that would leave the map opens via the host instead (the
    // chat sandbox may block new windows).
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest("a[href]");
      if (!a) return;
      var url = new URL(a.getAttribute("href"), location.href);
      if (url.protocol !== "https:" && url.protocol !== "http:") return;
      e.preventDefault();
      toHost({ type: "1sense:open", url: url.toString() });
    }, true);
  }
  var SITING = ${SITING_LIVE ? "true" : "false"};
  var ZONING = ${ZONING_LIVE ? "true" : "false"};
  var BRW_STOPS = [
    [0, "#efe4d0"],
    [50, "#e8cdb0"],
    [150, "#dda888"],
    [400, "#C05B2E"],
    [1000, "#8f3f1e"],
    [2500, "#5c2a16"]
  ];
  var LEGEND_LABELS = [
    "unter 50", "50 – 150", "150 – 400", "400 – 1.000", "1.000 – 2.500", "über 2.500"
  ];
  var NUTZUNG = {
    W: "Wohnen", G: "Gewerbe", M: "Gemischt", MI: "Gemischt",
    F: "Forst", LF: "Land-/Forstwirtschaft", L: "Landwirtschaft",
    SF: "Sonderfläche", S: "Sonstiges", B: "Bauland", E: "Entwicklung"
  };

  // ---- Legend ----
  var legendRows = document.getElementById("legendRows");
  for (var i = 0; i < BRW_STOPS.length; i++) {
    var row = document.createElement("div");
    row.className = "legend-row";
    var sw = document.createElement("span");
    sw.className = "legend-swatch";
    sw.style.background = BRW_STOPS[i][1];
    row.appendChild(sw);
    row.appendChild(document.createTextNode(LEGEND_LABELS[i]));
    legendRows.appendChild(row);
    var seg = document.createElement("span");
    seg.style.background = BRW_STOPS[i][1];
    seg.title = LEGEND_LABELS[i] + " €/m²";
    document.getElementById("legendRamp").appendChild(seg);
  }
  // Bavaria's actual land use (ALKIS-Tatsächliche Nutzung): land-use areas,
  // not parcels. n indexes TN_NAMES (same order as build_by_landuse.py).
  var TN_NAMES = [
    "Wohnbaufläche", "Fläche gemischter Nutzung", "Industrie- und Gewerbefläche",
    "Fläche besonderer funktionaler Prägung", "Sport-, Freizeit- und Erholungsfläche",
    "Friedhof", "Halde", "Bergbaubetrieb", "Tagebau, Grube, Steinbruch",
    "Straßenverkehr", "Weg", "Platz", "Bahnverkehr", "Flugverkehr", "Schiffsverkehr",
    "Landwirtschaft", "Wald", "Gehölz", "Heide", "Moor", "Sumpf",
    "Unland/Vegetationslose Fläche", "Fließgewässer", "Hafenbecken", "Stehendes Gewässer"
  ];
  var TN_GROUPS = [
    ["w", "#e3a58e", "Wohnen"], ["m", "#dfbf8f", "Gemischt"], ["g", "#b7a6c9", "Gewerbe, Abbau"],
    ["p", "#d6c27e", "Öffentlich geprägt"], ["e", "#b9d39d", "Freizeit, Friedhof"],
    ["v", "#cfcac4", "Verkehr"], ["a", "#eee4b5", "Landwirtschaft"], ["f", "#93b984", "Wald, Gehölz"],
    ["n", "#c3d1ad", "Heide, Moor, Unland"], ["h", "#9cc2df", "Gewässer"]
  ];
  // Generation units by MaStR Energieträger class (dc_tiles.py GEN_CLASS).
  var GEN_CLASSES = [
    ["w", "#3f8fa8", "Wind"], ["s", "#e0b000", "Solar"], ["f", "#55524d", "Kohle, Gas, Öl"],
    ["b", "#7f9a3b", "Biomasse, Abfall"], ["h", "#2f62b0", "Wasserkraft"], ["o", "#a87a5a", "Sonstige"]
  ];
  var legendGenRows = document.getElementById("legendGenRows");
  GEN_CLASSES.forEach(function (t) {
    var row = document.createElement("div");
    row.className = "legend-row";
    var sw = document.createElement("span");
    sw.className = "legend-dot";
    sw.style.background = t[1];
    row.appendChild(sw);
    row.appendChild(document.createTextNode(t[2]));
    legendGenRows.appendChild(row);
  });
  var legendTnRows = document.getElementById("legendTnRows");
  TN_GROUPS.forEach(function (t) {
    var row = document.createElement("div");
    row.className = "legend-row";
    var sw = document.createElement("span");
    sw.className = "legend-swatch";
    sw.style.background = t[1];
    row.appendChild(sw);
    row.appendChild(document.createTextNode(t[2]));
    legendTnRows.appendChild(row);
  });

  // ---- Color helpers: recolor the Liberty basemap to the sand palette ----
  function parseColor(str) {
    if (typeof str !== "string") return null;
    var s = str.trim().toLowerCase();
    var m = /^#([0-9a-f]{3})$/.exec(s);
    if (m) {
      return [parseInt(m[1][0] + m[1][0], 16), parseInt(m[1][1] + m[1][1], 16),
              parseInt(m[1][2] + m[1][2], 16), 1];
    }
    m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
    if (m) {
      return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16),
              parseInt(m[1].slice(4, 6), 16), m[2] ? parseInt(m[2], 16) / 255 : 1];
    }
    m = /^rgba?\\(([^)]+)\\)$/.exec(s);
    if (m) {
      var p = m[1].split(",").map(function (x) { return parseFloat(x); });
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    }
    m = /^hsla?\\(([^)]+)\\)$/.exec(s);
    if (m) {
      var q = m[1].split(",").map(function (x) { return parseFloat(x); });
      var rgb = hslToRgb(q[0] / 360, q[1] / 100, q[2] / 100);
      return [rgb[0], rgb[1], rgb[2], q.length > 3 ? q[3] : 1];
    }
    return null;
  }
  function hslToRgb(h, s, l) {
    if (s === 0) { var v = Math.round(l * 255); return [v, v, v]; }
    function hue(p, q, t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    var q2 = l < 0.5 ? l * (1 + s) : l + s - l * s;
    var p2 = 2 * l - q2;
    return [Math.round(hue(p2, q2, h + 1 / 3) * 255),
            Math.round(hue(p2, q2, h) * 255),
            Math.round(hue(p2, q2, h - 1 / 3) * 255)];
  }
  // Pulls the basemap onto 1Sense paper: every color is mixed toward a target
  // tone whose choice depends on the layer's role (ground, line, label, water).
  var PAPER_RGB = [244, 239, 236];
  var INK_RGB = [31, 35, 34];
  var WATER_RGB = [202, 216, 213];
  function mixColor(str, target, k) {
    var c = parseColor(str);
    if (!c) return str;
    var r = Math.round(c[0] + (target[0] - c[0]) * k);
    var g = Math.round(c[1] + (target[1] - c[1]) * k);
    var b = Math.round(c[2] + (target[2] - c[2]) * k);
    return "rgba(" + r + "," + g + "," + b + "," + c[3] + ")";
  }
  function walkColors(value, target, k) {
    if (typeof value === "string" && parseColor(value)) {
      return mixColor(value, target, k);
    }
    if (Array.isArray(value)) {
      return value.map(function (v) { return walkColors(v, target, k); });
    }
    if (value && typeof value === "object" && Array.isArray(value.stops)) {
      var out = {};
      for (var key in value) out[key] = value[key];
      out.stops = value.stops.map(function (st) {
        return [st[0], walkColors(st[1], target, k)];
      });
      return out;
    }
    return value;
  }
  function recolorProps(props, mapTarget) {
    if (!props) return;
    for (var key in props) {
      if (!/-color$/.test(key)) continue;
      var rule = mapTarget(key);
      if (rule) props[key] = walkColors(props[key], rule[0], rule[1]);
    }
  }
  function restyle(style) {
    var layers = (style.layers || []).filter(function (l) {
      // 3D building extrusions throw hard shadows that break the paper look.
      return l.type !== "fill-extrusion";
    });
    style.layers = layers;
    for (var i = 0; i < layers.length; i++) {
      var layer = layers[i];
      if (layer.id === "background" || layer.type === "background") {
        layer.paint = layer.paint || {};
        layer.paint["background-color"] = "#f4efec";
        continue;
      }
      var isWater = /water|waterway|ocean/.test(layer.id || "");
      var rule;
      if (isWater) {
        rule = function () { return [WATER_RGB, 0.8]; };
      } else if (layer.type === "symbol") {
        rule = function (key) {
          if (/halo/.test(key)) return [PAPER_RGB, 0.85];
          return [INK_RGB, 0.5]; // text + icons toward ink: keep labels readable
        };
      } else if (layer.type === "line") {
        rule = function () { return [PAPER_RGB, 0.55]; };
      } else {
        rule = function () { return [PAPER_RGB, 0.7]; };
      }
      recolorProps(layer.paint, rule);
      recolorProps(layer.layout, rule);
    }
    return style;
  }

  // ---- WMTS matrix mapping: Geobasis NRW DOP identifiers are web zoom - 5,
  // zero-padded to two digits ("00".."16"); col/row match the web grid. ----
  var DOP_RE = /(wmts_nw_dop\\/tiles\\/nw_dop\\/EPSG_3857_16\\/)(\\d+)\\//;
  function transformRequest(url) {
    var m = DOP_RE.exec(url);
    if (m) {
      var matrix = String(Number(m[2]) - 5);
      if (matrix.length < 2) matrix = "0" + matrix;
      return { url: url.replace(DOP_RE, "$1" + matrix + "/") };
    }
    return { url: url };
  }

  // ---- Map ----
  var protocol = new pmtiles.Protocol();
  maplibregl.addProtocol("pmtiles", protocol.tile);

  var PARCEL_MINZOOM = 13;
  var state = { view: "karte", parcels: true, brw: true, tn: true, grid: false, gen: false, b3d: false, bplan: false, selectedId: null, radius: null };

  fetch("https://tiles.openfreemap.org/styles/liberty")
    .then(function (r) { return r.json(); })
    .then(function (style) { start(restyle(style)); })
    .catch(function () {
      // Basemap unreachable: still show our own layers on plain paper.
      start({
        version: 8,
        glyphs: "https://fonts.openmaptiles.org/{fontstack}/{range}.pbf",
        sources: {},
        layers: [{ id: "background", type: "background",
                   paint: { "background-color": "#f4efec" } }]
      });
    });

  function start(style) {
    var map = new maplibregl.Map({
      container: "map",
      style: style,
      center: [6.9578, 50.9413],
      zoom: 15,
      hash: true,
      // No MapLibre credits box: one small credit line links to the sources page.
      attributionControl: false,
      locale: {
        "NavigationControl.ResetBearing": "Nach Norden ausrichten",
        "NavigationControl.ZoomIn": "Vergrößern",
        "NavigationControl.ZoomOut": "Verkleinern",
        "GeolocateControl.FindMyLocation": "Meinen Standort zeigen",
        "GeolocateControl.LocationNotAvailable": "Standort nicht verfügbar",
        "AttributionControl.ToggleAttribution": "Quellen ein-/ausblenden"
      },
      transformRequest: transformRequest
    });
    window._map = map; // debugging handle, carries no data
    // Compass shows bearing and tilt; a click turns the map back to north
    // and flat.
    map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), "top-right");
    map.addControl(new maplibregl.GeolocateControl({
      positionOptions: { enableHighAccuracy: true }
    }), "top-right");

    // ---- Aerial imagery beyond NRW: one open source per Land (verified
    // 2026-11-28, docs/germany-sources.md). No national open DOP exists (the
    // BKG mosaic is V-GeoBund only), so Länder sources are layered, each
    // limited to its Land's box; WMS tiles are transparent PNG outside the
    // Land so neighbours show through at borders. Sentinel-2 (10 m) is the
    // low-zoom base so Satellit also works zoomed out.
    var WMS = "SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:3857" +
      "&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&TRANSPARENT=TRUE";
    function wms(base, layers) { return [base + WMS + "&LAYERS=" + layers]; }
    var BY_TILES = [];
    for (var h = 1; h <= 9; h++) {
      BY_TILES.push("https://wmtsod" + h + ".bayernwolke.de/wmts/by_dop/smerc/{z}/{x}/{y}");
    }
    // Bottom to top. bounds: VG250 Land extents (+0.01°).
    var SAT_SOURCES = [
      { id: "sat-de", tiles: [
          "https://sgx.geodatenzentrum.de/wms_sen2europe?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=" +
          "&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg&LAYERS=rgb"],
        bounds: [5.8, 47.2, 15.1, 55.1], maxzoom: 13,
        attribution: "Satellit: Europäische Union, enthält veränderte Copernicus-Sentinel-Daten (BKG)" },
      { id: "sat-09", tiles: BY_TILES, bounds: [8.966, 47.26, 13.85, 50.574], maxzoom: 19,
        attribution: "Luftbilder Bayern: © Bayerische Vermessungsverwaltung, EU/Copernicus Sentinel-2, BKG (CC BY 4.0)" },
      { id: "sat-08", tiles: [
          "https://owsproxy.lgl-bw.de/owsproxy/ows/WMTS_LGL-BW_ATKIS_DOP_20_C?SERVICE=WMTS&REQUEST=GetTile" +
          "&VERSION=1.0.0&LAYER=DOP_20_C&STYLE=default&TILEMATRIXSET=GoogleMapsCompatible" +
          "&TILEMATRIX=GoogleMapsCompatible:{z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg"],
        bounds: [7.502, 47.522, 10.506, 49.801], maxzoom: 20,
        attribution: "Luftbilder: LGL-BW (2026) dl-de/by-2.0, www.lgl-bw.de" },
      { id: "sat-10", tiles: wms("https://geoportal.saarland.de/freewms/dop2023?", "sl_dop20_rgb"),
        bounds: [6.347, 49.102, 7.414, 49.649], attribution: "Luftbilder: © GeoBasis DE/LVGL-SL (2026)" },
      { id: "sat-07", tiles: wms("https://geo4.service24.rlp.de/wms/rp_dop20.fcgi?", "rp_dop20"),
        bounds: [6.102, 48.957, 8.518, 50.952], attribution: "Luftbilder: ©GeoBasis-DE / LVermGeoRP (2026), dl-de/by-2-0" },
      { id: "sat-06", tiles: wms("https://www.gds-srv.hessen.de/cgi-bin/lika-services/ogc-free-images.ows?", "he_dop_rgb"),
        bounds: [7.762, 49.385, 10.246, 51.667], attribution: "Luftbilder: HVBG Hessen (Daten verändert)" },
      { id: "sat-16", tiles: wms("https://www.geoproxy.geoportal-th.de/geoproxy/services/DOP?", "th_dop"),
        bounds: [9.867, 50.195, 12.664, 51.659], attribution: "Luftbilder: © GDI-Th (CC BY 4.0)" },
      { id: "sat-14", tiles: wms("https://geodienste.sachsen.de/wms_geosn_dop-rgb/guest?", "sn_dop_020"),
        bounds: [11.861, 50.162, 15.052, 51.695], attribution: "Luftbilder: Quelle: GeoSN, dl-de/by-2-0" },
      { id: "sat-15", tiles: wms("https://www.geodatenportal.sachsen-anhalt.de/wss/service/ST_LVermGeo_DOP_WMS_OpenData/guest?", "lsa_lvermgeo_dop20_2"),
        bounds: [10.551, 50.928, 13.197, 53.052], attribution: "Luftbilder: © GeoBasis-DE/LVermGeo ST" },
      { id: "sat-03", tiles: wms("https://opendata.lgln.niedersachsen.de/doorman/noauth/dop_wms?", "ni_dop20"),
        bounds: [6.336, 51.285, 11.608, 54.148], attribution: "Luftbilder: LGLN (2026) CC BY 4.0" },
      { id: "sat-04", tiles: wms("https://geodienste.bremen.de/wms_dop_lb?", "dop10_2025_HB,dop10_2025_BHV"),
        bounds: [8.472, 53.001, 9.001, 53.62], attribution: "Luftbilder: Landesamt GeoInformation Bremen" },
      { id: "sat-01", tiles: wms("https://dienste.gdi-sh.de/WMS_SH_DOP20col_OpenGBD?", "sh_dop20_rgb"),
        bounds: [7.511, 53.35, 11.682, 55.109], attribution: "Luftbilder: © GeoBasis-DE/LVermGeo SH/CC BY 4.0" },
      { id: "sat-02", tiles: [wms("https://geodienste.hamburg.de/wms_dop_zeitreihe_unbelaubt?", "dop_zeitreihe_unbelaubt")[0] + "&TIME=2026"],
        bounds: [8.094, 53.385, 10.336, 54.038], attribution: "Luftbilder: Freie und Hansestadt Hamburg, LGV" },
      { id: "sat-13", tiles: wms("https://www.geodaten-mv.de/dienste/adv_dop?", "mv_dop"),
        bounds: [10.584, 53.1, 14.422, 54.894], attribution: "Luftbilder: © GeoBasis-DE/M-V 2026 (CC BY 4.0)" },
      { id: "sat-12", tiles: wms("https://isk.geobasis-bb.de/mapproxy/dop20c/service/wms?", "bebb_dop20c"),
        bounds: [11.256, 51.349, 14.776, 53.569], attribution: "Luftbilder: © GeoBasis-DE/LGB, dl-de/by-2-0" },
      { id: "sat-11", tiles: wms("https://gdi.berlin.de/services/wms/truedop_2026?", "truedop_2026"),
        bounds: [13.078, 52.328, 13.77, 52.685], attribution: "Luftbilder: Geoportal Berlin (dl-de/zero-2.0)" }
    ];
    var SAT_LAYER_IDS = [];

    // Bavaria publishes no open parcel data; its open (CC BY 4.0) ALKIS
    // Parzellarkarte WMS still shows boundaries as an image — no parcel
    // numbers, nothing to click. The hint below says so in Bavaria.
    var BAVARIA_RING = ${JSON.stringify(BAVARIA_RING)};
    function inBavaria(lng, lat) {
      var inside = false;
      for (var i = 0, j = BAVARIA_RING.length - 1; i < BAVARIA_RING.length; j = i++) {
        var xi = BAVARIA_RING[i][0], yi = BAVARIA_RING[i][1];
        var xj = BAVARIA_RING[j][0], yj = BAVARIA_RING[j][1];
        if ((yi > lat) !== (yj > lat) && lng < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }

    map.on("load", function () {
      var origin = location.origin;

      SAT_SOURCES.forEach(function (s) {
        map.addSource(s.id, {
          type: "raster", tiles: s.tiles, tileSize: 256, bounds: s.bounds,
          minzoom: 5, maxzoom: s.maxzoom || 19, attribution: s.attribution
        });
        map.addLayer({ id: s.id + "-layer", type: "raster", source: s.id,
                       layout: { visibility: "none" } });
        SAT_LAYER_IDS.push(s.id + "-layer");
      });

      map.addSource("by-parcels", {
        type: "raster",
        tiles: ["https://geoservices.bayern.de/od/wms/alkis/v1/parzellarkarte?" + WMS +
                "&LAYERS=by_alkis_parzellarkarte_umr_schwarz"],
        tileSize: 256, bounds: [8.966, 47.26, 13.85, 50.574], minzoom: 15, maxzoom: 19,
        attribution: 'Parzellarkarte Bayern (Bild, zur Maßentnahme nur bedingt geeignet): Bayerische Vermessungsverwaltung – ' +
                     '<a href="https://www.geodaten.bayern.de">www.geodaten.bayern.de</a>, ' +
                     '<a href="https://creativecommons.org/licenses/by/4.0/deed.de">CC BY 4.0</a>'
      });
      // Bavaria's actual land use (ALKIS-TN, vector), clipped to Bavaria by
      // the data itself. Land-use areas, not parcels.
      map.addSource("by-tn", {
        type: "vector",
        url: "pmtiles://" + origin + "/map/tiles/landuse_by_v1.pmtiles",
        attribution: 'Tatsächliche Nutzung Bayern: Bayerische Vermessungsverwaltung – ' +
                     '<a href="https://www.geodaten.bayern.de">www.geodaten.bayern.de</a>, ' +
                     '<a href="https://creativecommons.org/licenses/by/4.0/deed.de">CC BY 4.0</a> [Daten bearbeitet]'
      });

      // Sachsen publishes Bodenrichtwerte openly only as a map image: the BORIS WMS image is free to use and embed
      // ("erlaubnis- und gebührenfrei"); the zone data is a paid extract.
      map.addSource("sn-brw", {
        type: "raster",
        tiles: ["https://www.landesvermessung.sachsen.de/fp/httpproxy/svcdep/wms/boris_2026?" +
                WMS.replace("WIDTH=256&HEIGHT=256", "WIDTH=512&HEIGHT=512") +
                "&LAYERS=brw_2026"],
        tileSize: 512, bounds: [11.87, 50.17, 15.04, 51.69], minzoom: 16, maxzoom: 19,
        attribution: "Bodenrichtwerte Sachsen (Bild): Quelle: GeoSN, dl-de/by-2-0"
      });

      map.addSource("dop", {
        type: "raster",
        tiles: ["https://www.wmts.nrw.de/geobasis/wmts_nw_dop/tiles/nw_dop/EPSG_3857_16/{z}/{x}/{y}"],
        tileSize: 256,
        minzoom: 5,
        maxzoom: 21,
        bounds: [5.69, 50.26, 9.69, 52.58],
        attribution: "Luftbilder: © Geobasis NRW (dl-de/zero-2.0)"
      });
      map.addSource("brw", {
        type: "vector",
        url: "pmtiles://" + origin + "/map/tiles/brw_v3.pmtiles",
        attribution: 'Bodenrichtwerte: amtliche Gutachterausschüsse der Länder; ©GeoBasis-DE / LVermGeoRP (2026), ' +
                     'dl-de/by-2-0, <a href="http://www.lvermgeo.rlp.de">www.lvermgeo.rlp.de</a> [Daten bearbeitet]; ' +
                     'Stadt Leipzig, Stadt Chemnitz 2026, Landeshauptstadt Dresden'
      });
      // Stromnetz: OpenStreetMap (ODbL), its own tileset — kept apart from the
      // cadastral data. Siting: BfN/BfG areas and MaStR generation.
      if (SITING) {
      map.addSource("grid", {
        type: "vector",
        url: "pmtiles://" + origin + "/map/tiles/grid_v2.pmtiles",
        attribution: 'Stromnetz: © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende (ODbL)'
      });
      map.addSource("generation", {
        type: "vector",
        url: "pmtiles://" + origin + "/map/tiles/generation_v2.pmtiles",
        attribution: "Erzeugung: Datenquelle: Marktstammdatenregister, © Bundesnetzagentur (dl-de/by-2.0)"
      });
      map.addSource("siting", {
        type: "vector",
        url: "pmtiles://" + origin + "/map/tiles/siting_v1.pmtiles",
        attribution: "Schutzgebiete © BfN 2026 · Wasserschutz-/Überschwemmungsgebiete © WasserBLIcK/BfG und Länder (CC BY 4.0) · " +
                     "Erzeugung: Marktstammdatenregister © Bundesnetzagentur (dl-de/by-2.0)"
      });
      }
      // Bauleitpläne: boundaries everywhere obtainable, vectorized content
      // (Festsetzungen) where a Land publishes it openly. Dedicated tileset.
      if (ZONING) {
      map.addSource("bplan", {
        type: "vector",
        url: "pmtiles://" + origin + "/map/tiles/bplan_v1.pmtiles",
        attribution: 'Bauleitpläne: XPlanung-Daten der Länder und Kommunen · <a href="/map/quellen">Quellen &amp; Lizenzen</a>'
      });
      }
      map.addSource("parcels", {
        type: "vector",
        url: "pmtiles://" + origin + "/map/tiles/${PARCELS_TILESET}",
        promoteId: "id",
        attribution: 'Flurstücke: ALKIS © GeoBasis-DE / Vermessungsverwaltungen der Länder, © GeoBasis-DE / BKG · <a href="/map/quellen">Quellen &amp; Lizenzen</a>'
      });
      map.addSource("buildings", {
        type: "vector",
        url: "pmtiles://" + origin + "/map/tiles/buildings_v3.pmtiles",
        attribution: '3D-Gebäude: LoD2 © GeoBasis-DE / Vermessungsverwaltungen der Länder · <a href="/map/quellen">Quellen &amp; Lizenzen</a>'
      });

      map.addLayer({
        id: "dop-layer",
        type: "raster",
        source: "dop",
        layout: { visibility: "none" },
        paint: { "raster-opacity": 1 }
      });

      var brwColor = ["interpolate", ["linear"],
                      ["coalesce", ["get", "brw_eur_m2"], 0]];
      for (var i = 0; i < BRW_STOPS.length; i++) {
        brwColor.push(BRW_STOPS[i][0], BRW_STOPS[i][1]);
      }
      map.addLayer({
        id: "brw-fill",
        type: "fill",
        source: "brw",
        "source-layer": "brw",
        paint: { "fill-color": brwColor, "fill-opacity": 0.28 }
      });
      map.addLayer({
        id: "brw-line",
        type: "line",
        source: "brw",
        "source-layer": "brw",
        minzoom: 12,
        paint: { "line-color": "#C05B2E", "line-width": 0.4, "line-opacity": 0.3 }
      });

      // B-Plan Geltungsbereiche: solid steel-blue line where the content is
      // vectorized, dashed where only the boundary is open. Off by default;
      // created with the chip's current state so a click before map load
      // is not lost.
      if (ZONING) {
      var bplanVis = state.bplan ? "visible" : "none";
      map.addLayer({
        id: "bplan-fill",
        type: "fill",
        source: "bplan",
        "source-layer": "bplan",
        minzoom: 10,
        layout: { visibility: bplanVis },
        paint: {
          "fill-color": "#3e5c76",
          "fill-opacity": ["case", ["==", ["get", "lv"], "content"], 0.10, 0.05]
        }
      });
      // Two outline layers: MapLibre does not accept a data-driven
      // line-dasharray (and a throwing addLayer would abort every layer
      // added after it), so content vs boundary is split by filter.
      var bplanLinePaint = {
        "line-color": "#3e5c76",
        "line-width": ["interpolate", ["linear"], ["zoom"], 11, 0.6, 16, 1.6],
        "line-opacity": 0.65
      };
      map.addLayer({
        id: "bplan-line",
        type: "line",
        source: "bplan",
        "source-layer": "bplan",
        minzoom: 10,
        filter: ["==", ["get", "lv"], "content"],
        layout: { visibility: bplanVis },
        paint: bplanLinePaint
      });
      map.addLayer({
        id: "bplan-line-boundary",
        type: "line",
        source: "bplan",
        "source-layer": "bplan",
        minzoom: 10,
        filter: ["!=", ["get", "lv"], "content"],
        layout: { visibility: bplanVis },
        paint: Object.assign({ "line-dasharray": [2.2, 1.6] }, bplanLinePaint)
      });
      map.addLayer({
        id: "bplan-label",
        type: "symbol",
        source: "bplan",
        "source-layer": "bplan",
        minzoom: 14,
        layout: {
          visibility: bplanVis,
          "text-field": ["get", "name"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 11,
          "symbol-placement": "point"
        },
        paint: {
          "text-color": "#3e5c76",
          "text-halo-color": "#faf6ef",
          "text-halo-width": 1.2
        }
      });
      }

      // LoD2 building models (official Geobasis NRW heights), off by default;
      // the 3D chip toggles the layer together with the camera pitch.
      map.addLayer({
        id: "buildings-3d",
        type: "fill-extrusion",
        source: "buildings",
        "source-layer": "buildings",
        minzoom: 13.5,
        layout: { visibility: "none" },
        paint: {
          "fill-extrusion-color": "#e9e1da",
          "fill-extrusion-height": ["get", "h"],
          "fill-extrusion-opacity": 0.92,
          "fill-extrusion-vertical-gradient": true
        }
      });
      // Hovered / selected building part. The LoD2 tiles carry no feature ids,
      // so the highlight is a copy of the clicked geometry, extruded a hair
      // higher than the model so it draws on top.
      map.addSource("bldg-hl", { type: "geojson", data: EMPTY_FC });
      [["bldg-hover", "#e2a585", 0.95], ["bldg-sel", "#C05B2E", 0.95]].forEach(function (l) {
        map.addLayer({
          id: l[0], type: "fill-extrusion", source: "bldg-hl",
          filter: ["==", ["get", "role"], l[0]],
          paint: {
            "fill-extrusion-color": l[1],
            "fill-extrusion-height": ["+", ["get", "h"], 0.4],
            "fill-extrusion-opacity": l[2],
            "fill-extrusion-vertical-gradient": true
          }
        });
      });


      map.addLayer({
        id: "sn-brw-layer",
        type: "raster",
        source: "sn-brw",
        minzoom: 16,
        layout: { visibility: "none" },
        paint: { "raster-opacity": 0.6 }
      });

      var tnColor = ["match", ["get", "g"]];
      TN_GROUPS.forEach(function (t) { tnColor.push(t[0], t[1]); });
      tnColor.push("#dddddd");
      map.addLayer({
        id: "by-tn-fill",
        type: "fill",
        source: "by-tn",
        "source-layer": "tn",
        minzoom: 10,
        layout: { visibility: "none" },
        paint: {
          "fill-color": tnColor,
          "fill-opacity": ["interpolate", ["linear"], ["zoom"], 10, 0.3, 16, 0.42]
        }
      });

      map.addLayer({
        id: "by-parcels-layer",
        type: "raster",
        source: "by-parcels",
        layout: { visibility: "none" },
        paint: { "raster-opacity": 0.55 }
      });

      map.addLayer({
        id: "parcel-fill",
        type: "fill",
        source: "parcels",
        "source-layer": "parcels",
        paint: {
          // Hover tint so the parcel under the cursor is visibly clickable.
          "fill-color": "#C05B2E",
          "fill-opacity": [
            "case",
            ["boolean", ["feature-state", "hover"], false], 0.14,
            0
          ]
        }
      });
      map.addLayer({
        id: "parcel-line",
        type: "line",
        source: "parcels",
        "source-layer": "parcels",
        paint: {
          "line-color": INK,
          "line-opacity": ["interpolate", ["linear"], ["zoom"], 13, 0.25, 16, 0.55],
          "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.3, 17, 1.4]
        }
      });
      // Parcels matching the filter card (tile attributes u/b/v/bc/fa).
      map.addLayer({
        id: "parcel-match",
        type: "fill",
        source: "parcels",
        "source-layer": "parcels",
        layout: { visibility: "none" },
        filter: ["==", ["get", "id"], ""],
        paint: { "fill-color": "#C05B2E", "fill-opacity": 0.32 }
      });
      // The site (touching parcels of the same actual use) of the selected parcel.
      map.addLayer({
        id: "parcel-site",
        type: "fill",
        source: "parcels",
        "source-layer": "parcels",
        filter: ["==", ["get", "site"], "-"],
        paint: { "fill-color": "#C05B2E", "fill-opacity": 0.14 }
      });
      map.addLayer({
        id: "parcel-selected",
        type: "line",
        source: "parcels",
        "source-layer": "parcels",
        filter: ["==", ["get", "id"], ""],
        paint: { "line-color": "#C05B2E", "line-width": 2.5 }
      });

      // Schutzgebiete (fills), then Stromnetz on top. Hidden until toggled.
      if (SITING) {
      [["prot", "#5f8f4e"], ["n2k", "#7fa86a"], ["lsg", "#b5c99a"], ["wsg", "#5b8fb0"], ["flood", "#3d6fb6"]]
        .forEach(function (l) {
          map.addLayer({
            id: "siting-" + l[0], type: "fill", source: "siting", "source-layer": l[0],
            layout: { visibility: "none" },
            paint: { "fill-color": l[1], "fill-opacity": 0.22, "fill-outline-color": l[1] }
          });
        });
      var KV_COLOR = ["step", ["coalesce", ["get", "kv"], 0], "#9a9a9a", 110, "#d08a2e", 220, "#c0392b", 380, "#7b2d8e"];
      var KV_WIDTH = ["interpolate", ["linear"], ["zoom"], 6, ["step", ["get", "kv"], 0.5, 220, 1, 380, 1.4], 14, ["step", ["get", "kv"], 1.5, 220, 2.5, 380, 3.5]];
      // Overhead lines solid, cables (OSM power=cable) dashed.
      map.addLayer({
        id: "grid-lines", type: "line", source: "grid", "source-layer": "lines",
        filter: ["!=", ["get", "t"], "cable"],
        layout: { visibility: "none", "line-join": "round" },
        paint: { "line-color": KV_COLOR, "line-width": KV_WIDTH }
      });
      map.addLayer({
        id: "grid-cables", type: "line", source: "grid", "source-layer": "lines",
        filter: ["==", ["get", "t"], "cable"],
        layout: { visibility: "none" },
        paint: { "line-color": KV_COLOR, "line-width": KV_WIDTH, "line-dasharray": [2, 1.5] }
      });
      // Generation units (MaStR, >= 1 MW): below the substations so those
      // stay on top. The tiles carry per-size minzooms.
      var genColor = ["match", ["get", "c"]];
      GEN_CLASSES.forEach(function (t) { genColor.push(t[0], t[1]); });
      genColor.push("#a87a5a");
      map.addLayer({
        id: "gen-units", type: "circle", source: "generation", "source-layer": "gen",
        layout: { visibility: "none", "circle-sort-key": ["get", "mw"] },
        paint: {
          "circle-color": genColor,
          "circle-radius": ["interpolate", ["linear"], ["zoom"],
            5, ["interpolate", ["linear"], ["sqrt", ["get", "mw"]], 1, 1.5, 10, 3, 32, 6],
            12, ["interpolate", ["linear"], ["sqrt", ["get", "mw"]], 1, 3.5, 3.2, 5, 10, 8, 32, 13]],
          "circle-opacity": 0.85,
          "circle-stroke-color": "#1f2322", "circle-stroke-width": 0.6, "circle-stroke-opacity": 0.5
        }
      });
      map.addLayer({
        id: "grid-subs", type: "circle", source: "grid", "source-layer": "substations",
        layout: { visibility: "none" },
        filter: [">=", ["coalesce", ["get", "kv"], 0], 110],
        paint: {
          "circle-color": KV_COLOR,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 2, 12, 5, 15, 8],
          "circle-stroke-color": "#fff", "circle-stroke-width": 1
        }
      });
      map.addLayer({
        id: "grid-subs-label", type: "symbol", source: "grid", "source-layer": "substations",
        minzoom: 11,
        layout: {
          visibility: "none",
          "text-field": ["concat", ["coalesce", ["get", "name"], "Umspannwerk"], " · ", ["to-string", ["get", "kv"]], " kV"],
          "text-size": 11, "text-offset": [0, 1.2], "text-anchor": "top", "text-font": ["Noto Sans Regular"]
        },
        filter: [">=", ["coalesce", ["get", "kv"], 0], 110],
        paint: { "text-color": "#1f2322", "text-halo-color": "#fff", "text-halo-width": 1.2 }
      });
      // A chip pressed before the map finished loading still applies.
      [[chipGrid, GRID_LAYERS.concat(["grid-subs-label"])], [chipGen, ["gen-units"]],
       [chipProt, ["siting-prot", "siting-n2k", "siting-lsg", "siting-wsg", "siting-flood"]]]
        .forEach(function (c) {
          if (!c[0].classList.contains("active")) return;
          c[1].forEach(function (id) { map.setLayoutProperty(id, "visibility", "visible"); });
        });
      }

      // In the 3D view a click on a building wins over the parcel below it.
      map.on("click", function (e) {
        // A tap (or click) right on a grid line / substation explains it and
        // pins the info; touch gets a wider hit area than a mouse.
        var oe = e.originalEvent || {};
        var touch = oe.pointerType === "touch" || oe.pointerType === "pen" ||
                    (window.matchMedia && window.matchMedia("(hover: none)").matches);
        var g = gridFeatureAt(e.point, touch ? 12 : 4);
        if (g) { showGridPopup(g, e.lngLat, true); return; }
        if (gridPinned) closeGridPopup();
        var b = buildingAt(e.point);
        if (b) { selectBuilding(b); return; }
        var id = null;
        if (state.parcels) {
          var pf = map.queryRenderedFeatures(e.point, { layers: ["parcel-fill"] });
          id = pf.length && pf[0].properties && pf[0].properties.id;
        }
        if (id) { if (rsListMode()) { rsPick(id); return; } selectParcel(id); return; }
        var tn = landUseAt(e.point);
        if (tn) selectLandUse(tn);
      });
      map.on("mousemove", "by-tn-fill", function (e) {
        if (!buildingAt(e.point)) map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", "by-tn-fill", function () { map.getCanvas().style.cursor = ""; });
      map.on("mousemove", function (e) {
        var g = gridFeatureAt(e.point, 5);
        if (g) {
          showGridPopup(g, e.lngLat, false);
          map.getCanvas().style.cursor = "pointer";
          return;
        }
        if (gridPopup && !gridPinned) { closeGridPopup(); map.getCanvas().style.cursor = ""; }
        var b = buildingAt(e.point);
        setBuildingHighlight("bldg-hover", b);
        if (b) {
          clearHover();
          map.getCanvas().style.cursor = "pointer";
        } else if (overBuilding) {
          map.getCanvas().style.cursor = "";  // the parcel handler re-sets it over a parcel
        }
        overBuilding = !!b;
      });
      var overBuilding = false;
      map.on("mouseout", function () { setBuildingHighlight("bldg-hover", null); });
      var hoverId = null;
      function clearHover() {
        if (hoverId !== null) {
          map.setFeatureState(
            { source: "parcels", sourceLayer: "parcels", id: hoverId },
            { hover: false }
          );
          hoverId = null;
        }
      }
      map.on("mousemove", "parcel-fill", function (e) {
        if (buildingAt(e.point)) return;
        map.getCanvas().style.cursor = "pointer";
        if (!e.features || !e.features.length) return;
        var fid = e.features[0].id;
        if (fid === hoverId) return;
        clearHover();
        hoverId = fid;
        map.setFeatureState(
          { source: "parcels", sourceLayer: "parcels", id: fid },
          { hover: true }
        );
      });
      map.on("mouseleave", "parcel-fill", function () {
        map.getCanvas().style.cursor = "";
        clearHover();
      });

      updateZoomHint();
      map.on("moveend", updateZoomHint);
      map.on("moveend", syncRegionalLayers);
      syncRegionalLayers();
      // A tap on 3D or Satellit during a slow first load changed state before
      // these layers existed: apply that state now.
      map.setLayoutProperty("buildings-3d", "visibility", state.b3d ? "visible" : "none");
      if (state.view === "satellit") setView("satellit");
    });

    // ---- UI state ----
    var btnKarte = document.getElementById("btnKarte");
    var btnSat = document.getElementById("btnSat");
    var chipParcels = document.getElementById("chipParcels");
    var chipBrw = document.getElementById("chipBrw");
    var chip3d = document.getElementById("chip3d");
    var chipTn = document.getElementById("chipTn");
    var legend = document.getElementById("legend");
    // The legend is a slim colour bar until clicked; then the full rows.
    function toggleLegend() {
      var open = legend.classList.toggle("compact") === false;
      legend.setAttribute("aria-expanded", open ? "true" : "false");
    }
    legend.addEventListener("click", function (e) { if (!e.target.closest("a")) toggleLegend(); });
    legend.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleLegend(); } });
    var legendBrw = document.getElementById("legendBrw");
    var legendTn = document.getElementById("legendTn");
    var legendGrid = document.getElementById("legendGrid");
    var legendGen = document.getElementById("legendGen");
    var panel = document.getElementById("panel");
    var panelId = document.getElementById("panelId");
    var panelKicker = document.getElementById("panelKicker");
    var panelBody = document.getElementById("panelBody");
    // The ownership teaser belongs to a parcel; Bavarian land-use and
    // building panels have none.
    var panelLocked = document.getElementById("panelLocked");
    var zoomHint = document.getElementById("zoomHint");

    function setView(view) {
      state.view = view;
      // Required credits: OpenStreetMap always, the Länder's aerial imagery in satellite view.
      document.getElementById("mapCredit").textContent = view === "satellit"
        ? "© OpenStreetMap-Mitwirkende · Luftbilder: Vermessungsverwaltungen der Länder, BKG"
        : "© OpenStreetMap-Mitwirkende";
      btnKarte.classList.toggle("active", view === "karte");
      btnSat.classList.toggle("active", view === "satellit");
      if (!map.getLayer("dop-layer")) return;
      syncRegionalLayers();
      // Ink lines disappear on imagery — switch parcel strokes to paper.
      var lineColor = view === "satellit" ? "#ffffff" : INK;
      var lineOpacity = view === "satellit"
        ? ["interpolate", ["linear"], ["zoom"], 13, 0.4, 16, 0.85]
        : ["interpolate", ["linear"], ["zoom"], 13, 0.25, 16, 0.55];
      map.setPaintProperty("parcel-line", "line-color", lineColor);
      map.setPaintProperty("parcel-line", "line-opacity", lineOpacity);
    }
    // Regional raster layers (each Land's imagery, Bavaria's outline image)
    // are shown only where their Land overlaps the view. MapLibre lists the
    // attribution of every visible source regardless of its bounds, so this
    // keeps the credits to the Länder actually on screen — and skips tile
    // requests to servers whose area is out of view.
    var REGIONAL = SAT_SOURCES.map(function (s) {
      return { layer: s.id + "-layer", bounds: s.bounds, sat: true };
    }).concat([
      { layer: "dop-layer", bounds: [5.69, 50.26, 9.69, 52.58], sat: true },
      { layer: "by-parcels-layer", bounds: [8.966, 47.26, 13.85, 50.574], sat: false },
      { layer: "by-tn-fill", bounds: [8.966, 47.26, 13.85, 50.574], sat: false, tn: true },
      { layer: "sn-brw-layer", bounds: [11.87, 50.17, 15.04, 51.69], sat: false, brw: true }
    ]);
    // Bavaria's box reaches west to 8.97°E and would switch its layers on in
    // Stuttgart or Fulda: test its real outline at a 5×5 grid over the view.
    function viewTouchesBavaria(v) {
      for (var i = 0; i <= 4; i++) {
        for (var j = 0; j <= 4; j++) {
          if (inBavaria(v[0] + (v[2] - v[0]) * i / 4, v[1] + (v[3] - v[1]) * j / 4)) return true;
        }
      }
      return false;
    }
    function syncRegionalLayers() {
      var b = map.getBounds();
      var v = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
      var touchesBavaria = viewTouchesBavaria(v);
      REGIONAL.forEach(function (r) {
        if (!map.getLayer(r.layer)) return;
        var hit = r.bounds[0] <= v[2] && r.bounds[2] >= v[0] &&
                  r.bounds[1] <= v[3] && r.bounds[3] >= v[1];
        if (r.layer === "sat-09-layer" || r.layer === "by-parcels-layer" || r.layer === "by-tn-fill") {
          hit = hit && touchesBavaria;
        }
        var on = hit && (r.sat ? state.view === "satellit" : r.brw ? state.brw : r.tn ? state.tn : state.parcels);
        map.setLayoutProperty(r.layer, "visibility", on ? "visible" : "none");
      });
      // The Nutzung chip and legend exist only where Bavaria is in view.
      chipTn.hidden = !touchesBavaria;
      chipTn.classList.toggle("active", state.tn);
      var showTn = touchesBavaria && state.tn && map.getZoom() >= 10;
      legendBrw.hidden = !state.brw;
      legendTn.hidden = !showTn;
      legendGrid.hidden = !state.grid;
      legendGen.hidden = !state.gen;
      legend.style.display = state.brw || showTn || state.grid || state.gen ? "" : "none";
    }

    btnKarte.addEventListener("click", function () { setView("karte"); syncBasemapBtn(); });
    btnSat.addEventListener("click", function () { setView("satellit"); syncBasemapBtn(); });
    var basemapBtn = document.getElementById("basemapBtn");
    function syncBasemapBtn() { basemapBtn.textContent = state.view === "satellit" ? "Karte" : "Satellit"; }
    basemapBtn.addEventListener("click", function () {
      setView(state.view === "satellit" ? "karte" : "satellit");
      syncBasemapBtn();
    });

    function syncLayers() {
      chipParcels.classList.toggle("active", state.parcels);
      chipBrw.classList.toggle("active", state.brw);
      var vis = function (on) { return on ? "visible" : "none"; };
      syncRegionalLayers();
      ["parcel-fill", "parcel-line", "parcel-selected"].forEach(function (id) {
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", vis(state.parcels));
      });
      ["brw-fill", "brw-line"].forEach(function (id) {
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", vis(state.brw));
      });      applyFilters();
    }
    chipParcels.addEventListener("click", function () {
      state.parcels = !state.parcels; syncLayers();
    });
    chipBrw.addEventListener("click", function () {
      state.brw = !state.brw; syncLayers();
    });
    chipTn.addEventListener("click", function () {
      state.tn = !state.tn; syncLayers();
    });
    var chipBplan = document.getElementById("chipBplan");
    chipBplan.addEventListener("click", function () {
      state.bplan = !state.bplan;
      chipBplan.classList.toggle("active", state.bplan);
      ["bplan-fill", "bplan-line", "bplan-line-boundary", "bplan-label"].forEach(function (id) {
        if (map.getLayer(id)) {
          map.setLayoutProperty(id, "visibility", state.bplan ? "visible" : "none");
        }
      });
    });
    chip3d.addEventListener("click", function () {
      state.b3d = !state.b3d;
      chip3d.classList.toggle("active", state.b3d);
      if (map.getLayer("buildings-3d")) {
        map.setLayoutProperty("buildings-3d", "visibility",
          state.b3d ? "visible" : "none");
      }
      if (state.b3d) {
        var z = map.getZoom();
        map.easeTo({ pitch: 55, zoom: z < 14 ? 15.5 : z, duration: 800 });
      } else {
        setBuildingHighlight("bldg-hover", null);
        setBuildingHighlight("bldg-sel", null);
        map.easeTo({ pitch: 0, duration: 600 });
      }
    });

    // ---- Stromnetz / Schutzgebiete layer chips
    var chipGrid = document.getElementById("chipGrid");
    var chipProt = document.getElementById("chipProt");
    var chipGen = document.getElementById("chipGen");
    chipGen.addEventListener("click", function () {
      toggleLayers(chipGen, ["gen-units"]);
      state.gen = chipGen.classList.contains("active");
      if (!state.gen) closeGridPopup();
      syncRegionalLayers();
    });
    function toggleLayers(chip, ids) {
      var on = !chip.classList.contains("active");
      chip.classList.toggle("active", on);
      ids.forEach(function (id) {
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
      });
    }
    chipGrid.addEventListener("click", function () {
      toggleLayers(chipGrid, GRID_LAYERS.concat(["grid-subs-label"]));
      state.grid = chipGrid.classList.contains("active");
      if (!state.grid) closeGridPopup();
      syncRegionalLayers();
    });

    // ---- Stromnetz: say what a line / substation is. Only attributes the
    // OSM data carries are shown; missing ones are left out.
    var GRID_LAYERS = ["grid-lines", "grid-cables", "grid-subs"];
    var SUB_KIND = {
      transmission: "Übertragungsnetz", distribution: "Verteilnetz", industrial: "Industrieanlage",
      generation: "Kraftwerksanschluss", transition: "Übergang Freileitung/Kabel",
      converter: "Konverterstation (Gleichstrom)", switching: "Schaltanlage",
      transformer: "Umspanner", measurement: "Messstelle"
    };
    var gridPopup = null, gridPinned = false, gridKey = "";
    function gridFeatureAt(point, tol) {
      if ((!state.grid && !state.gen) || !map.getLayer("grid-lines")) return null;
      var box = [[point.x - tol, point.y - tol], [point.x + tol, point.y + tol]];
      if (state.grid) {
        var subs = map.queryRenderedFeatures(box, { layers: ["grid-subs"] });
        if (subs.length) return subs[0];
      }
      if (state.gen) {
        // Nearest unit to the pointer (wind farms stand close together).
        var units = map.queryRenderedFeatures(box, { layers: ["gen-units"] });
        if (units.length) {
          var best = null, bd = Infinity;
          units.forEach(function (u) {
            var q = map.project(u.geometry.coordinates);
            var d = (q.x - point.x) * (q.x - point.x) + (q.y - point.y) * (q.y - point.y);
            if (d < bd) { bd = d; best = u; }
          });
          // Units placed on the same point (e.g. blocks of one plant put at a
          // Kreis centre) are summed, not hidden under each other.
          var at = String(best.geometry.coordinates), seen = {};
          best._stack = units.filter(function (u) {
            var k = String(u.properties.i);  // a unit can sit in two tiles' buffers
            if (String(u.geometry.coordinates) !== at || seen[k]) return false;
            seen[k] = true; return true;
          });
          return best;
        }
      }
      if (!state.grid) return null;
      var lines = map.queryRenderedFeatures(box, { layers: ["grid-lines", "grid-cables"] });
      if (!lines.length) return null;
      // Highest voltage first where lines run together.
      lines.sort(function (a, b) { return (Number(b.properties.kv) || 0) - (Number(a.properties.kv) || 0); });
      return lines[0];
    }
    function gpRow(label, value, list) {
      // OSM joins several names with ";" (or ","): show them as a list.
      var v = list ? String(value || "").replace(/\\s*[;,]\\s*/g, ", ") : String(value || "");
      return v ? '<div class="gp-row"><span>' + label + "</span><span>" + esc(v) + "</span></div>" : "";
    }
    function gridHtml(f) {
      var p = f.properties || {};
      var kv = Number(p.kv) || 0;
      var html;
      if (f.layer.id === "gen-units") return genHtml(p, f._stack || []);
      if (f.layer.id === "grid-subs") {
        html = '<div class="gp-title">' + (p.kind === "converter" ? "Konverterstation" :
                                           p.kind === "switching" ? "Schaltanlage" : "Umspannwerk") + "</div>" +
          gpRow("Name", p.name, true) +
          gpRow("Spannung", kv ? kv + " kV" + (p.kv_source === "lines" ? " (aus angeschlossenen Leitungen abgeleitet)" : "") : "") +
          gpRow("Art", SUB_KIND[p.kind]) +
          gpRow("Betreiber", p.operator, true);
      } else {
        var cable = p.t === "cable";
        var dc = p.dc === true || p.dc === "true";
        html = '<div class="gp-title">' + (cable ? "Kabel" : "Freileitung") + (kv ? " " + kv + " kV" : "") + "</div>" +
          gpRow("Name", p.name, true) +
          gpRow("Stromart", dc ? "Gleichstrom (HGÜ)" : "") +
          gpRow("Spannungsebene", kv >= 220 ? "Höchstspannung" : kv >= 60 ? "Hochspannung" : "") +
          gpRow("Betreiber", p.operator, true);
      }
      return html + '<div class="gp-note">Stromnetz: © OpenStreetMap-Mitwirkende (ODbL), Angaben ohne Gewähr. ' +
        "Freie Netzanschlusskapazität ist nicht öffentlich.</div>";
    }
    // MaStR Energieträger as registered; the title is a plain-language label.
    var GEN_TITLE = {
      "Wind": "Windenergieanlage", "Solare Strahlungsenergie": "Photovoltaikanlage",
      "Braunkohle": "Braunkohle-Einheit", "Steinkohle": "Steinkohle-Einheit", "Erdgas": "Erdgas-Einheit",
      "Mineralölprodukte": "Mineralöl-Einheit", "Biomasse": "Biomasse-Einheit", "Wasser": "Wasserkraft-Einheit",
      "nicht biogener Abfall": "Abfall-Einheit", "Klärschlamm": "Klärschlamm-Einheit", "Geothermie": "Geothermie-Einheit"
    };
    var GEN_LOC = {
      unit: "Standort laut Register",
      osm_plant: "Register ohne Koordinaten – beim zugehörigen Kraftwerk in OpenStreetMap eingezeichnet",
      gemeinde: "Register ohne Koordinaten – ungefähr, Mitte der Gemeinde",
      kreis: "Register ohne Koordinaten – ungefähr, Mitte des Kreises"
    };
    function fmtMw(v) { return v.toLocaleString(LOC, { maximumFractionDigits: 1 }) + " MW"; }
    function genHtml(p, stack) {
      var mw = Number(p.mw);
      var total = 0;
      stack.forEach(function (u) { total += Number(u.properties.mw) || 0; });
      return '<div class="gp-title">' + esc(GEN_TITLE[p.carrier] || "Erzeugungseinheit") + "</div>" +
        gpRow("Energieträger", p.carrier) +
        gpRow("Leistung", mw ? fmtMw(mw) + " (brutto)" : "") +
        (stack.length > 1 ? gpRow("An diesem Punkt", stack.length + " Einheiten, zusammen " + fmtMw(total)) : "") +
        '<div class="gp-note" style="margin-top:3px">' + esc(GEN_LOC[p.loc] || "") + "</div>" +
        '<div class="gp-note">Eine Einheit im Marktstammdatenregister (z. B. eine Windturbine, ein ' +
        "Kraftwerksblock), in Betrieb. Datenquelle: Marktstammdatenregister, © Bundesnetzagentur " +
        "(dl-de/by-2.0). Freie Netzanschlusskapazität ist nicht öffentlich.</div>";
    }
    function showGridPopup(f, lngLat, pinned) {
      if (gridPopup && gridPinned && !pinned) return;  // a tapped/clicked popup stays until closed
      if (f.geometry && f.geometry.type === "Point") lngLat = f.geometry.coordinates;  // anchor on the dot
      var key = f.layer.id + JSON.stringify(f.properties);
      if (gridPopup && !gridPinned && !pinned) {       // hover: move the open one
        gridPopup.setLngLat(lngLat);
        if (key !== gridKey) { gridPopup.setHTML(gridHtml(f)); gridKey = key; }
        return;
      }
      closeGridPopup();
      gridKey = key;
      gridPinned = pinned;
      gridPopup = new maplibregl.Popup({ closeButton: pinned, closeOnClick: false,
                                         maxWidth: Math.min(280, window.innerWidth - 48) + "px",
                                         className: "grid-pop", offset: 8 })
        .setLngLat(lngLat).setHTML(gridHtml(f)).addTo(map);
      gridPopup.on("close", function () { gridPopup = null; gridPinned = false; });
    }
    function closeGridPopup() {
      if (gridPopup) { var p = gridPopup; gridPopup = null; gridPinned = false; p.remove(); }
    }
    chipProt.addEventListener("click", function () {
      toggleLayers(chipProt, ["siting-prot", "siting-n2k", "siting-lsg", "siting-wsg", "siting-flood"]);
    });

    // ---- Filter card: tints matching parcels and lists the top ones in view.
    // Works on the tile attributes (u class, b BRW, v land value, bc buildings,
    // fa floor area), so filtering costs no API calls.
    var filtersEl = document.getElementById("filters");
    var chipFilter = document.getElementById("chipFilter");
    var fResults = document.getElementById("fResults");
    var fSort = document.getElementById("fSort");
    var fState = { classes: {}, bldg: "", excl: {}, au: {} };
    var serverIds = null, serverTimer = null, serverSeq = 0;
    // Siting filters live in their own tables (OSM-derived data is kept out
    // of the parcel tiles), so they run as a server search for the view.
    function serverMode() {
      return !!state.radius || num("fSubKm") !== null || Object.keys(fState.excl).some(function (k) { return fState.excl[k]; }) ||
        fSort.value === "sub";
    }
    function serverQuery() {
      var b = map.getBounds();
      var q = state.radius
        ? ["center=" + state.radius.center[0].toFixed(5) + "," + state.radius.center[1].toFixed(5),
           "radius_km=" + state.radius.km]
        : ["bbox=" + [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map(function (v) { return v.toFixed(5); }).join(",")];
      var cls = Object.keys(fState.classes).filter(function (k) { return fState.classes[k]; });
      if (cls.length) q.push("cls=" + cls.join(","));
      [["fAreaMin", "min_m2"], ["fAreaMax", "max_m2"], ["fBrwMin", "min_brw"], ["fBrwMax", "max_brw"],
       ["fValMin", "min_value"], ["fValMax", "max_value"], ["fSubKm", "sub_km"]].forEach(function (r) {
        var v = num(r[0]);
        if (v !== null) q.push(r[1] + "=" + v);
      });
      q.push("sub_kv=" + document.getElementById("fSubKv").value);
      if (fState.bldg) q.push("bldg=" + fState.bldg);
      var ex = Object.keys(fState.excl).filter(function (k) { return fState.excl[k]; });
      if (ex.length) q.push("exclude=" + ex.join(","));
      var sortMap = { v: "value_desc", area_m2: "area_desc", b: "brw_desc", fa: "floor_area_desc", sub: "substation_asc",
                      d: "distance_asc" };
      q.push("sort=" + sortMap[fSort.value]);
      return q.join("&");
    }
    function runServerSearch() {
      clearTimeout(serverTimer);
      serverTimer = setTimeout(function () {
        var b = map.getBounds();
        if (!state.radius && (b.getEast() - b.getWest()) * (b.getNorth() - b.getSouth()) > 1) {
          fResults.innerHTML = '<li class="f-empty">Für Standortfilter näher heranzoomen (max. ca. 70 × 110 km).</li>';
          return;
        }
        var seq = ++serverSeq;
        fResults.innerHTML = '<li class="f-empty">Suche …</li>';
        fetch("/map/api/search?" + serverQuery())
          .then(function (r) { return r.json(); })
          .then(function (data) {
            if (seq !== serverSeq) return;
            if (!data || !data.ok) {
              fResults.innerHTML = '<li class="f-empty">' + esc((data && data.error && data.error.message) || "Suche nicht möglich.") + "</li>";
              return;
            }
            serverIds = data.parcels.map(function (p) { return p.id; });
            if (map.getLayer("parcel-match")) {
              var inSet = ["in", ["get", "id"], ["literal", serverIds]], auF = tileOnlyExpr();
              map.setFilter("parcel-match", auF ? ["all", inSet, auF] : inSet);
              map.setLayoutProperty("parcel-match", "visibility", state.parcels ? "visible" : "none");
            }
            var listed = data.parcels;
            var auNow = tileOnlyExpr();
            if (auNow) {
              // The server does not know actual use yet: keep the parcels whose
              // loaded tile feature matches.
              var okIds = {};
              map.querySourceFeatures("parcels", { sourceLayer: "parcels",
                filter: ["all", ["in", ["get", "id"], ["literal", serverIds]], auNow] })
                .forEach(function (f) { okIds[f.properties.id] = true; });
              listed = listed.filter(function (p) { return okIds[p.id]; });
            }
            renderRows(listed.slice(0, 20).map(function (p) {
              var kv = document.getElementById("fSubKv").value;
              return { id: p.id, u: null, area_m2: p.size_m2, municipality: p.municipality,
                       label: p.asset_class ? ASSET_LABEL[p.asset_class] : null,
                       v: p.est_land_value_eur, b: p.brw_eur_m2,
                       sub: p.substation_km ? p.substation_km[kv + "kv"] : null, dist: p.distance_km };
            }), data.parcels.length === 100);
          })
          .catch(function () { fResults.innerHTML = '<li class="f-empty">Suche nicht möglich.</li>'; });
      }, 350);
    }
    var ASSET_LABEL = { residential: "Wohnen", mixed: "Gemischt", commercial: "Gewerbe", special: "Sondergebiet",
                        public: "Gemeinbedarf", agricultural: "Landwirtschaft", forest: "Wald", other: "Sonstige" };
    var CLASS_LABEL = { w: "Wohnen", m: "Gemischt", g: "Gewerbe", s: "Sondergebiet", p: "Gemeinbedarf",
                        a: "Landwirtschaft", f: "Wald", x: "Sonstige" };
    function num(id) {
      // "2,5" and "2.5" are decimals; "10.000" / "1.250.000" are German thousands.
      var v = document.getElementById(id).value.trim().replace(/\\s/g, "");
      if (v.indexOf(",") >= 0) v = v.replace(/\\./g, "").replace(",", ".");
      else if (/^\\d{1,3}(\\.\\d{3})+$/.test(v)) v = v.replace(/\\./g, "");
      return v === "" || isNaN(Number(v)) ? null : Number(v);
    }
    function filterExpr() {
      var all = ["all"];
      var cls = Object.keys(fState.classes).filter(function (k) { return fState.classes[k]; });
      if (cls.length) all.push(["in", ["get", "u"], ["literal", cls]]);
      var au = auExpr();
      if (au) all.push(au);
      [["fAreaMin", "area_m2", ">="], ["fAreaMax", "area_m2", "<="], ["fBrwMin", "b", ">="],
       ["fBrwMax", "b", "<="], ["fValMin", "v", ">="], ["fValMax", "v", "<="]].forEach(function (r) {
        var v = num(r[0]);
        if (v !== null) all.push(["all", ["has", r[1]], [r[2], ["get", r[1]], v]]);
      });
      var site = siteExpr();
      if (site) all.push(site);
      if (fState.bldg === "1") all.push(["all", ["has", "bc"], [">", ["get", "bc"], 0]]);
      if (fState.bldg === "0") all.push(["all", ["has", "bc"], ["==", ["get", "bc"], 0]]);
      return all.length > 1 ? all : null;
    }
    // Actual use (TN) is a tile attribute: au = dominant use, a2 = second use
    // (>= 20 %), ap = share of au in % (only when < 95), pk = car-park m².
    function siteExpr() {
      var ha = num("fSiteMin");
      return ha === null ? null
        : [">=", ["max", ["to-number", ["get", "sa"], 0], ["to-number", ["get", "area_m2"], 0]], ha * 10000];
    }
    // Filters only the tiles know (the server search does not have them yet).
    function tileOnlyExpr() {
      var e = ["all"], a = auExpr(), si = siteExpr();
      if (a) e.push(a);
      if (si) e.push(si);
      return e.length > 1 ? e : null;
    }
    function auExpr() {
      var codes = [];
      Object.keys(fState.au).forEach(function (k) { if (fState.au[k]) codes = codes.concat(k.split(",")); });
      if (!codes.length) return null;
      var e = ["any", ["in", ["get", "au"], ["literal", codes]]];
      if (codes.indexOf("parking") >= 0) e.push(["==", ["get", "a2"], "parking"]);
      return e;
    }
    var AU_LABEL = { residential: "Wohnbaufläche", mixed: "Gemischte Nutzung", retail_services: "Handel und Dienstleistung",
      industrial: "Industrie und Gewerbe", commercial: "Industrie- und Gewerbefläche", storage: "Lager / Logistik",
      utility: "Ver- und Entsorgung", parking: "Parkplatz", square: "Platz", public: "Öffentliche Zwecke",
      farmstead: "Hofstelle (Land-/Forstwirtschaft)", arable: "Ackerland", grassland: "Grünland", agriculture: "Landwirtschaft",
      garden: "Garten / Kleingarten", leisure: "Sport, Freizeit, Grünanlage", forest: "Wald / Gehölz",
      natural: "Heide, Moor, Unland", water: "Gewässer", road: "Straße / Weg", rail: "Bahnverkehr", airport: "Flugverkehr",
      port: "Hafen / Schiffsverkehr", cemetery: "Friedhof", extraction: "Abbau / Halde", other: "Sonstige" };
    function actualUseHtml(id) {
      var f = null;
      try {
        f = map.querySourceFeatures("parcels", { sourceLayer: "parcels", filter: ["==", ["get", "id"], id] })[0];
      } catch (e) { f = null; }
      var p = f && f.properties;
      if (!p || !p.au) return "";
      var txt = esc(AU_LABEL[p.au] || p.au) + (p.ap !== "" && p.ap !== undefined ? " (" + p.ap + " %)" : "");
      if (p.a2) txt += ", daneben " + esc(AU_LABEL[p.a2] || p.a2);
      var row = factRow("Tatsächliche Nutzung", txt);
      if (p.pk && Number(p.pk) > 0 && p.au !== "parking") row += factRow("davon Parkplatz", "ca. " + fmtArea(Number(p.pk)));
      if (p.site && map.getLayer("parcel-site")) map.setFilter("parcel-site", ["==", ["get", "site"], p.site]);
      if (p.site) {
        row += factRow("Zusammenhängend", p.sn + " Flurstücke gleicher Nutzung · " + fmtArea(Number(p.sa)) +
          ' <span class="site-note" title="Angrenzende Flurstücke mit gleicher tatsächlicher Nutzung. Benachbarte Flurstücke haben meist verschiedene Eigentümer – kein Hinweis auf ein zusammen erwerbbares oder bebaubares Grundstück.">ⓘ</span>');
      }
      return row;
    }
    function fmtEuro(v) {
      return Number(v).toLocaleString(LOC, { maximumFractionDigits: 0 }) + " €";
    }
    function renderResults() {
      if (serverMode()) { runServerSearch(); return; }
      fResults.innerHTML = "";
      if (!map.getLayer("parcel-match") || map.getZoom() < 13) {
        fResults.innerHTML = '<li class="f-empty">Zum Auflisten näher heranzoomen.</li>';
        return;
      }
      var expr = filterExpr();
      var feats = map.queryRenderedFeatures({ layers: [expr ? "parcel-match" : "parcel-fill"] });
      var seen = {}, rows = [];
      feats.forEach(function (f) {
        var p = f.properties || {};
        if (!p.id || seen[p.id]) return;
        seen[p.id] = true;
        rows.push(p);
      });
      var key = fSort.value === "sub" ? "v" : fSort.value;
      rows = rows.filter(function (p) { return p[key] !== undefined && p[key] !== null; })
        .sort(function (a, b) { return b[key] - a[key]; }).slice(0, 20);
      renderRows(rows, false);
    }
    function renderRows(rows, more) {
      fResults.innerHTML = "";
      if (!rows.length) {
        fResults.innerHTML = '<li class="f-empty">Keine passenden Flurstücke ' + (state.radius ? "im Umkreis" : "im Ausschnitt") + ".</li>";
        return;
      }
      var key = fSort.value;
      rows.forEach(function (p) {
        var li = document.createElement("li");
        var main = document.createElement("span");
        main.className = "r-main";
        // While filtering by actual use, show it (with a car park share) instead of the BRW zone.
        var cls = p.label || (auExpr() && p.au ? AU_LABEL[p.au] + (p.au !== "parking" && p.a2 === "parking" ? " + Parkplatz" : "")
          : (p.u ? CLASS_LABEL[p.u] : null));
        main.textContent = (cls ? cls + " · " : "") + fmtArea(p.area_m2) +
          (p.municipality ? " · " + p.municipality : "");
        var val = document.createElement("span");
        val.className = "r-val";
        val.textContent = key === "d" ? (p.dist !== null && p.dist !== undefined ? p.dist.toLocaleString(LOC, { maximumFractionDigits: 1 }) + " km" : "–")
          : key === "sub" ? (p.sub !== null && p.sub !== undefined ? p.sub.toLocaleString(LOC) + " km" : "–")
          : key === "v" ? (p.v ? fmtEuro(p.v) : "–") : key === "b" ? (p.b ? fmtEur(p.b) : "–")
          : key === "fa" ? fmtArea(p.fa) : fmtArea(p.area_m2);
        li.appendChild(main);
        li.appendChild(val);
        li.addEventListener("click", function () { selectParcel(p.id); });
        fResults.appendChild(li);
      });
      if (more) {
        var li = document.createElement("li");
        li.className = "f-empty";
        li.textContent = state.radius
          ? "Die 100 ersten Treffer im Umkreis – Filter verfeinern oder Umkreis verkleinern."
          : "Mehr als 100 Treffer im Ausschnitt – Filter verfeinern oder näher heranzoomen.";
        fResults.appendChild(li);
      }
    }
    function applyFilters() {
      if (serverMode()) {
        chipFilter.classList.add("has-filter");
        runServerSearch();
        return;
      }
      serverIds = null;
      var expr = filterExpr();
      chipFilter.classList.toggle("has-filter", !!expr);
      if (map.getLayer("parcel-match")) {
        map.setFilter("parcel-match", expr || ["==", ["get", "id"], ""]);
        map.setLayoutProperty("parcel-match", "visibility", expr && state.parcels ? "visible" : "none");
      }
      if (!filtersEl.hidden) renderResults();
    }
    chipFilter.addEventListener("click", function () {
      filtersEl.hidden = !filtersEl.hidden;
      chipFilter.classList.toggle("active", !filtersEl.hidden);
      if (!filtersEl.hidden) renderResults();
    });
    document.getElementById("filtersClose").addEventListener("click", function () {
      filtersEl.hidden = true;
      chipFilter.classList.remove("active");
    });
    document.querySelectorAll("#fClasses .chip").forEach(function (b) {
      b.addEventListener("click", function () {
        var u = b.getAttribute("data-u");
        fState.classes[u] = !fState.classes[u];
        b.classList.toggle("active", fState.classes[u]);
        applyFilters();
      });
    });
    document.querySelectorAll("#fActual .chip").forEach(function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-au");
        fState.au[k] = !fState.au[k];
        b.classList.toggle("active", fState.au[k]);
        applyFilters();
      });
    });
    document.querySelectorAll("#fBldg .chip").forEach(function (b) {
      b.addEventListener("click", function () {
        fState.bldg = b.getAttribute("data-b");
        document.querySelectorAll("#fBldg .chip").forEach(function (o) { o.classList.toggle("active", o === b); });
        applyFilters();
      });
    });
    ["fAreaMin", "fAreaMax", "fSiteMin", "fBrwMin", "fBrwMax", "fValMin", "fValMax"].forEach(function (id) {
      document.getElementById(id).addEventListener("change", applyFilters);
    });
    fSort.addEventListener("change", applyFilters);
    document.getElementById("fSubKm").addEventListener("change", applyFilters);
    document.getElementById("fSubKv").addEventListener("change", applyFilters);
    document.querySelectorAll("#fExcl .chip").forEach(function (b) {
      b.addEventListener("click", function () {
        var on = !b.classList.contains("active");
        b.classList.toggle("active", on);
        b.getAttribute("data-x").split(",").forEach(function (x) { fState.excl[x] = on; });
        applyFilters();
      });
    });
    document.querySelectorAll("#fLocked .chip, #fExport").forEach(function (b) {
      b.addEventListener("click", function () { document.getElementById("fLockedMsg").hidden = false; });
    });
    document.getElementById("fReset").addEventListener("click", function () {
      fState = { classes: {}, bldg: "", excl: {}, au: {} };
      document.querySelectorAll("#fActual .chip").forEach(function (b) { b.classList.remove("active"); });
      document.querySelectorAll("#fExcl .chip").forEach(function (b) { b.classList.remove("active"); });
      document.getElementById("fSubKm").value = "";
      fSort.value = "v";
      document.querySelectorAll("#fClasses .chip").forEach(function (b) { b.classList.remove("active"); });
      document.querySelectorAll("#fBldg .chip").forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-b") === ""); });
      ["fAreaMin", "fAreaMax", "fSiteMin", "fBrwMin", "fBrwMax", "fValMin", "fValMax"].forEach(function (id) {
        document.getElementById(id).value = "";
      });
      if (map.getLayer("parcel-match")) map.setLayoutProperty("parcel-match", "visibility", "none");
      applyFilters();
    });
    // Tiles arrive after a filter change or a move: list again once the map
    // has finished rendering, so the list never shows a half-loaded view.
    map.on("idle", function () {
      if (!filtersEl.hidden && !serverMode()) renderResults();
    });
    // Radius results do not depend on the viewport, so panning does not re-query.
    map.on("moveend", function () { if (!filtersEl.hidden && serverMode() && !state.radius) renderResults(); });

    var ZOOM_HINT = zoomHint.textContent;
    function updateZoomHint() {
      var c = map.getCenter();
      if (state.parcels && map.getZoom() >= 8 && inBavaria(c.lng, c.lat)) {
        zoomHint.textContent = "Bayern stellt Flurstücke nicht als offene Daten bereit: " +
          "Grenzen nur als Kartenbild. Ein Klick zeigt die tatsächliche Nutzung der Fläche.";
        zoomHint.classList.add("show");
        return;
      }
      zoomHint.textContent = ZOOM_HINT;
      zoomHint.classList.toggle("show", state.parcels && map.getZoom() < PARCEL_MINZOOM);
    }

    // ---- Parcel panel ----
    function formatId(id) {
      // 05 2601 007 00123 (/0004) — readable grouping of the Kennzeichen.
      var m = /^(\\d{2})(\\d{4})(\\d{3})(\\d{5})(?:\\/(\\d{4}))?$/.exec(id);
      if (!m) return id;
      var s = m[1] + " " + m[2] + " " + m[3] + " " + m[4];
      return m[5] ? s + " / " + m[5] : s;
    }
    function fmtArea(v) {
      if (v === null || v === undefined) return null;
      return Number(v).toLocaleString(LOC, { maximumFractionDigits: 0 }) + " m²";
    }
    function fmtEur(v) {
      if (v === null || v === undefined) return null;
      return Number(v).toLocaleString(LOC, { maximumFractionDigits: 2 }) + " €/m²";
    }
    function factRow(label, value, cls) {
      if (value === null || value === undefined || value === "") return "";
      return '<div class="fact"><dt>' + label + '</dt><dd' +
        (cls ? ' class="' + cls + '"' : "") + ">" + value + "</dd></div>";
    }
    function esc(s) {
      return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    }

    // ---- 3D buildings: hover, click, facts from the LoD2 tile ----
    var hl = { "bldg-hover": null, "bldg-sel": null };
    function buildingAt(point) {
      if (!state.b3d || !map.getLayer("buildings-3d") || map.getZoom() < 13.5) return null;
      var f = map.queryRenderedFeatures(point, { layers: ["buildings-3d"] });
      return f.length ? f[0] : null;
    }
    function setBuildingHighlight(role, f) {
      var src = map.getSource("bldg-hl");
      if (!src) return;
      var next = f ? { type: "Feature", geometry: f.geometry,
                       properties: { role: role, h: Number(f.properties && f.properties.h) || 0 } } : null;
      var prev = hl[role];
      if (!prev && !next) return;
      if (prev && next && JSON.stringify(prev.geometry) === JSON.stringify(next.geometry)) return;
      hl[role] = next;
      src.setData({ type: "FeatureCollection",
                    features: [hl["bldg-hover"], hl["bldg-sel"]].filter(Boolean) });
    }
    // Polygon rings in lng/lat -> m² (local equirectangular; fine at building scale).
    function ringArea(ring, lat0) {
      var kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540, a = 0;
      for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        a += (ring[j][0] * kx) * (ring[i][1] * ky) - (ring[i][0] * kx) * (ring[j][1] * ky);
      }
      return Math.abs(a) / 2;
    }
    function inRing(pt, ring) {
      var inside = false;
      for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
        if ((yi > pt[1]) !== (yj > pt[1]) &&
            pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }
    function buildingFacts(f) {
      var g = f.geometry || {};
      var polys = g.type === "MultiPolygon" ? g.coordinates : g.type === "Polygon" ? [g.coordinates] : [];
      if (!polys.length || !polys[0][0] || !polys[0][0].length) return null;
      var outer = polys[0][0];
      var lat0 = outer[0][1], area = 0;
      polys.forEach(function (rings) {
        rings.forEach(function (r, k) { area += (k === 0 ? 1 : -1) * ringArea(r, lat0); });
      });
      // A point inside the footprint, to find the parcel underneath: the
      // vertex mean, else the middle of a short chord near the first corner.
      var sx = 0, sy = 0;
      outer.forEach(function (c) { sx += c[0]; sy += c[1]; });
      var inside = [sx / outer.length, sy / outer.length];
      if (!inRing(inside, outer) && outer.length > 2) {
        inside = [(outer[0][0] + outer[1][0] + outer[2][0]) / 3, (outer[0][1] + outer[1][1] + outer[2][1]) / 3];
      }
      var h = Number(f.properties && f.properties.h) || 0;
      var floors = Math.max(1, Math.round(h / 3));
      return { h: h, footprint: area, floors: floors, gfa: area * floors, at: inside };
    }
    function selectBuilding(f) {
      var b = buildingFacts(f);
      if (!b) return;
      setBuildingHighlight("bldg-sel", f);
      var pid = null;
      if (state.parcels && map.getLayer("parcel-fill")) {
        var pf = map.queryRenderedFeatures(map.project(b.at), { layers: ["parcel-fill"] });
        pid = pf.length && pf[0].properties ? pf[0].properties.id : null;
      }
      if (pid) { selectParcel(pid, b); return; }
      state.selectedId = null;
      state.building = b;
      if (map.getLayer("parcel-selected")) map.setFilter("parcel-selected", ["==", ["get", "id"], ""]);
      panel.hidden = false;
      panelKicker.textContent = "Gebäude";
      panelId.textContent = "LoD2-Gebäudeteil";
      panelLocked.hidden = inBavaria(b.at[0], b.at[1]);
      if (panelLocked.hidden) {
        var tn = landUseAt(map.project(b.at));
        panelBody.innerHTML = buildingHtml(b) + (tn ? landUseHtml(tn) : "") +
          '<div class="panel-note">' + BY_NO_PARCELS + "</div>";
        return;
      }
      panelBody.innerHTML = buildingHtml(b) + '<div class="panel-note">' +
        (state.parcels ? "Kein Flurstück unter diesem Gebäude gefunden."
                       : "Flurstücke einblenden, um das Flurstück unter dem Gebäude zu sehen.") + "</div>";
    }

    // ---- Bavaria: actual land use instead of parcel data ----
    var BY_NO_PARCELS = "Bayern stellt Flurstücke nicht als offene Daten bereit: hier gibt es keine " +
      "Flurstücksnummer, keine Flurstücksfläche und keinen Bodenrichtwert. Die Grenzen sind nur als " +
      "Kartenbild zu sehen (Parzellarkarte, zur Maßentnahme nur bedingt geeignet).";
    function landUseAt(point) {
      if (!state.tn || !map.getLayer("by-tn-fill") ||
          map.getLayoutProperty("by-tn-fill", "visibility") !== "visible") return null;
      var f = map.queryRenderedFeatures(point, { layers: ["by-tn-fill"] });
      return f.length ? f[0] : null;
    }
    function landUseHtml(f) {
      var p = f.properties || {};
      var art = TN_NAMES[Number(p.n)] || "Nutzungsfläche";
      return '<div class="f-group"><div class="f-label">Tatsächliche Nutzung (ALKIS)</div><dl class="facts">' +
        factRow("Nutzungsart", esc(art)) +
        (p.b ? factRow("Bezeichnung", esc(p.b)) : "") +
        '</dl><div class="panel-note" style="margin-top:4px">Nutzungsfläche, kein Flurstück: eine Fläche ' +
        "kann mehrere Flurstücke umfassen und ein Flurstück mehrere Nutzungen. Quelle: Bayerische " +
        'Vermessungsverwaltung – <a href="https://www.geodaten.bayern.de" target="_blank" rel="noopener">' +
        "www.geodaten.bayern.de</a>, CC BY 4.0.</div></div>";
    }
    function selectLandUse(f) {
      state.selectedId = null;
      state.building = null;
      setBuildingHighlight("bldg-sel", null);
      if (map.getLayer("parcel-selected")) map.setFilter("parcel-selected", ["==", ["get", "id"], ""]);
      panel.hidden = false;
      panelLocked.hidden = true;
      panelKicker.textContent = "Bayern · Nutzung";
      panelId.textContent = TN_NAMES[Number((f.properties || {}).n)] || "Nutzungsfläche";
      panelBody.innerHTML = landUseHtml(f) + '<div class="panel-note">' + BY_NO_PARCELS + "</div>";
    }
    function buildingHtml(b) {
      var m = function (v) { return Number(v).toLocaleString(LOC, { maximumFractionDigits: 1 }) + " m"; };
      return '<div class="f-group"><div class="f-label">Gebäude (ausgewählt)</div><dl class="facts">' +
        factRow("Höhe (LoD2)", m(b.h)) +
        factRow("Geschosse", "ca. " + b.floors) +
        factRow("Grundfläche", "ca. " + fmtArea(b.footprint)) +
        factRow("Geschossfläche", "ca. " + fmtArea(b.gfa)) +
        '</dl><div class="panel-note" style="margin-top:4px">Gebäudeteil aus dem amtlichen LoD2-Modell; ' +
        "Geschosse bei 3 m je Geschoss geschätzt, Geschossfläche = Grundfläche × Geschosse.</div></div>";
    }

    // Without the paid plan: ANON_PARCELS different parcels in total, then
    // 1Sense Pro. The server decides for accounts; for visitors without an
    // account this device keeps the total (and the server a daily backstop).
    var ANON_PARCELS = ${ANON_PARCEL_LIMIT}, SEEN_KEY = "1s_seen", gateShown = false;
    function seenIds() { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || "[]"); } catch (e) { return []; } }
    function markSeen(id) {
      var l = seenIds(); if (l.indexOf(id) >= 0) return;
      l.push(id); try { localStorage.setItem(SEEN_KEY, JSON.stringify(l.slice(-50))); } catch (e) { /* private mode */ }
    }
    function gated(id) { return !!CLERK_PK && !signedIn() && seenIds().indexOf(id) < 0 && seenIds().length >= ANON_PARCELS; }
    var seenMerged = false;
    function mergeSeen() {
      if (seenMerged || !signedIn() || !seenIds().length) return;
      seenMerged = true;
      acctFetch("/map/api/me/seen", { method: "POST", body: JSON.stringify({ ids: seenIds() }) }).catch(function () { seenMerged = false; });
    }
    function showGate() {
      gateShown = true;
      panelLocked.hidden = true;
      document.getElementById("panelPrint").style.display = "none";
      document.getElementById("panelSave").hidden = true;
      panelBody.innerHTML = '<div class="gate"><div class="locked-title">Weiter mit 1Sense Pro</div>' +
        '<p>Sie haben ' + ANON_PARCELS + ' Flurstücke kostenlos angesehen. Mit 1Sense Pro öffnen Sie beliebig viele Flurstücke ' +
        'und erhalten Early Access zu Eigentümerketten.</p>' +
        '<button class="locked-cta" id="gateSignIn" type="button">1Sense Pro ansehen</button></div>';
      document.getElementById("gateSignIn").addEventListener("click", function () {
        if (STRIPE_PK) payOpen(); else needSignIn();
      });
    }
    // Print view of a parcel: signed in, it gets the login (a short-lived token
    // in the #fragment, which never reaches a server log) so it is not counted.
    document.getElementById("panelPrint").addEventListener("click", function (e) {
      if (!signedIn()) return;
      e.preventDefault();
      var href = this.getAttribute("href"), w = window.open("", "_blank");
      authHeaders().then(function (h) {
        var tok = h.authorization ? h.authorization.slice(7) : "";
        var url = href + (tok ? "#t=" + encodeURIComponent(tok) : "");
        if (w) w.location.href = url; else location.href = url;
      });
    });
    function selectParcel(id, building) {
      // A returning account holder: wait once for the sign-in to load before gating.
      if (gated(id) && hadAccount() && !window.Clerk && !window.__clerkTried) {
        window.__clerkTried = true;
        var again = function () { selectParcel(id, building); };
        loadClerk().then(again, again);
        return;
      }
      gateShown = false;
      document.getElementById("panelPrint").style.display = "";
      state.building = building || null;
      if (!building) setBuildingHighlight("bldg-sel", null);
      panelKicker.textContent = building ? "Flurstück · Gebäude" : "Flurstück";
      panelLocked.hidden = false;
      state.selectedId = id;
      if (map.getLayer("parcel-selected")) {
        map.setFilter("parcel-selected", ["==", ["get", "id"], id]);
      }
      panel.hidden = false;
      rsNavUpdate();
      panelId.textContent = formatId(id);
      document.getElementById("panelPrint").href = "/map/print?p=" + encodeURIComponent(id);
      acctPanelState(id);
      if (map.getLayer("parcel-site")) map.setFilter("parcel-site", ["==", ["get", "site"], "-"]);
      if (gated(id)) { showGate(); return; }
      panelBody.innerHTML = '<div class="panel-loading">Lade Daten …</div>';
      authHeaders().then(function (h) { return fetch("/map/api/parcel?id=" + encodeURIComponent(id), { headers: h }); })
        .then(function (r) {
          return r.json().then(function (data) { return { status: r.status, data: data }; });
        })
        .then(function (res) { renderPanel(res.status, res.data); })
        .catch(function () {
          panelBody.innerHTML =
            '<div class="panel-error">Daten konnten nicht geladen werden. Bitte später erneut versuchen.</div>';
        });
    }

    function renderPanel(status, data) {
      if (data && data.error && data.error.code === "parcel_limit") { showGate(); return; }
      if (data && data.ok === true && !signedIn() && state.selectedId) markSeen(state.selectedId);
      if (!data || data.ok !== true) {
        var msg = status === 429
          ? "Tageslimit für Abfragen erreicht. Morgen geht es weiter — oder Early Access anfordern."
          : "Zu diesem Flurstück liegen keine Daten vor.";
        panelBody.innerHTML = '<div class="panel-error">' + msg + "</div>";
        return;
      }
      var p = data.parcel || {};
      var html = state.building ? buildingHtml(state.building) +
        '<div class="f-label" style="margin-top:10px">Flurstück</div>' : "";
      html += '<dl class="facts">';
      html += factRow("Fläche", fmtArea(p.area_m2));
      html += factRow("Gemeinde", p.municipality ? esc(p.municipality) : null);
      html += factRow("Kreis", p.kreis ? esc(p.kreis) : null);
      html += factRow("Gemarkung", p.gemarkung ? esc(p.gemarkung) : null);
      html += factRow("Flur", p.flur ? esc(p.flur) : null);
      html += factRow("Flurstück", p.zaehler
        ? esc(p.zaehler.replace(/^0+(?=\\d)/, "")) +
          (p.nenner ? " / " + esc(p.nenner.replace(/^0+(?=\\d)/, "")) : "")
        : null);
      var zones = data.brw_zones;
      if (zones && zones.length) {
        var z = zones[0];
        html += factRow("Bodenrichtwert", fmtEur(z.brw_eur_m2), "brw-value");
        var nutz = z.nutzungsart ? (NUTZUNG[z.nutzungsart] || esc(z.nutzungsart)) : null;
        html += factRow("Nutzung", nutz);
        html += factRow("Stichtag", z.stand ? esc(z.stand) : null);
        if (zones.length > 1) {
          for (var i = 1; i < zones.length; i++) {
            html += factRow("Weitere Zone", fmtEur(zones[i].brw_eur_m2));
          }
        }
      } else if (data.brw_unavailable) {
        var brwLand = String(p.id || "").slice(0, 2);
        html += factRow("Bodenrichtwert", brwLand === "14"
          ? "nur als Kartenbild (ab Zoom 16 in der Karte)"
          : "nicht offen veröffentlicht");
      }
      if (p.asset_class) html += factRow("Nutzung (BRW-Zone)", esc(ASSET_LABEL[p.asset_class] || p.asset_class));
      html += actualUseHtml(p.id || state.selectedId);
      if (p.est_land_value_eur) html += factRow("Bodenwert geschätzt", fmtEuro(p.est_land_value_eur));
      if (p.bldg_count !== null && p.bldg_count !== undefined) {
        html += factRow("Gebäude (3D)", p.bldg_count
          ? p.bldg_count + " · ca. " + fmtArea(p.bldg_floor_area_m2) + " Geschossfläche"
          : "keine");
      }
      html += "</dl>";
      html += zoningHtml(data);
      html += '<div class="f-group street" id="streetImg" style="margin-top:10px"></div>';
      html += sitingHtml(data, p);
      panelBody.innerHTML = html;
      loadStreetImage(p);
    }

    // ---- Street-level photo near the parcel (open imagery, looked up by our
    // API; the photo loads from its publisher). Says so when there is none.
    function licenseName(l) {
      return String(l || "").replace(/^CC-/, "CC ").replace(/-(\\d)/, " $1");
    }
    var COMPASS = ["Norden", "Nordosten", "Osten", "Südosten", "Süden", "Südwesten", "Westen", "Nordwesten"];
    function dirName(b) { return COMPASS[Math.round(((b % 360) + 360) % 360 / 45) % 8]; }
    function loadStreetImage(p) {
      dropInlinePano();
      var box = document.getElementById("streetImg");
      // Look at the clicked building when the panel came from one, else at
      // the parcel's centre.
      var b = state.building && state.building.at;
      var t = b ? { lat: b[1], lng: b[0] } : p.centroid;
      if (!box || !t) { if (box) box.remove(); return; }
      var id = p.id, what = b ? "Gebäude" : "Flurstück";
      box.innerHTML = '<div class="f-label">Straßenansicht</div><div class="panel-note" style="margin-top:2px">Suche Straßenbilder …</div>';
      // v: bump when the answer format changes (browsers cache it for a day)
      fetch("/map/api/streetview?v=2&lat=" + t.lat.toFixed(5) + "&lng=" + t.lng.toFixed(5))
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (state.selectedId !== id || !document.body.contains(box)) return;
          var im = d && d.image;
          if (!im) {
            box.innerHTML = '<div class="f-label">Straßenansicht</div><div class="panel-note" style="margin-top:2px">' +
              "Keine offenen Straßenbilder im Umkreis von 80 m" +
              (d && d.checked ? " (geprüft: " + esc(d.checked.join(", ")) + ")" : "") + ".</div>";
            return;
          }
          var url = function (u) {  // attribute-safe, https only
            return /^https:\\/\\//.test(String(u)) ? esc(u).replace(/"/g, "&quot;") : "#";
          };
          var page = url(im.page), pic, view;
          var dist = "ca. " + im.distance_m + " m " + (b ? "vom Gebäude" : "vom Flurstücksmittelpunkt");
          if (im.kind === "pano" && im.pano && im.heading !== null) {
            // 360° picture: show a ~90° slice of the equirectangular image
            // centred on the bearing to the target (image centre = camera
            // heading). background-size 400% = 90° across the box; the 4:3
            // box shows the band around the horizon.
            var f = (((im.bearing - im.heading) / 360 + 0.5) % 1 + 1) % 1;
            var posX = ((4 * f - 0.5) / 3) * 100;
            // The static slice shows at once; the draggable 360° view replaces
            // it as soon as the viewer has loaded (like a map's street-view preview).
            pic = '<div class="street-live"><span class="street-pano" role="img" ' +
              'aria-label="360°-Straßenbild, Blick zum ' + what + '" style="background-image:url(&quot;' + url(im.pano) +
              '&quot;);background-position:' + posX.toFixed(3) + '% 50%"></span><div class="street-live-psv"></div>' +
              '<button type="button" class="street-enlarge" title="Vergrößern und in der Straße umsehen" aria-label="Vergrößern">' +
              '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M1 5V1h4M9 1h4v4M13 9v4H9M5 13H1V9" ' +
              'fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button></div>';
            view = "360°-Foto, ziehen zum Umsehen; Blick zum " + what + " (nach " + dirName(im.bearing) + "), " + dist;
          } else {
            pic = '<button type="button" class="street-pic" title="Straßenansicht öffnen"><img src="' + url(im.thumb) +
              '" alt="Straßenbild nahe dem ' + what + '" loading="lazy" referrerpolicy="no-referrer"></button>';
            view = im.facing === true ? "Foto blickt Richtung " + what + ", " + dist
              : im.facing === false ? "Foto " + dist + "; es blickt nicht zum " + what + " (Kamera nach " +
                  dirName(im.heading) + ", " + what + " liegt im " + dirName(im.bearing) + ")"
              : "Foto " + dist + ", Blickrichtung unbekannt";
          }
          box.innerHTML = '<div class="f-label">Straßenansicht</div>' + pic +
            '<div class="panel-note" style="margin-top:4px">' + view +
            (im.taken ? ", aufgenommen " + esc(fmtDay(im.taken)) : "") +
            ". Quelle: " +
            '<a href="' + page + '" target="_blank" rel="noopener">' + esc(im.source) + "</a> (Urheber auf der Bildseite), " +
            '<a href="' + url(im.license_url) + '" target="_blank" rel="noopener">' + esc(licenseName(im.license)) + "</a>.</div>" +
            '<button type="button" class="street-open">' + (im.pic ? "In der Straße umsehen ›" : "Größer ansehen ›") + "</button>";
          var open = function () { openStreetViewer(im, t, what); };
          var flat = box.querySelector(".street-pic");
          if (flat) flat.addEventListener("click", open);
          var big = box.querySelector(".street-enlarge");
          if (big) big.addEventListener("click", open);
          var live = box.querySelector(".street-live-psv");
          if (live) inlinePano(live, im);
          box.querySelector(".street-open").addEventListener("click", open);
        })
        .catch(function () { if (document.body.contains(box)) box.remove(); });
    }

    // ---- Result sets from chat searches: /map?s=<id> highlights and frames
    // the stored matches; /map?p=<id> opens one parcel. The row list itself
    // comes once its layout is chosen; until then a header chip shows the
    // count and the criteria.
    var rs = { set: null, bounds: null };
    var rsChip = document.getElementById("rsChip");
    function rsFit() {
      var wide = isWide();
      var side = wide && (document.body.classList.contains("rs-mode") || !panel.hidden);
      if (rs.bounds) map.fitBounds(rs.bounds, { padding: { top: 80, bottom: wide ? 80 : Math.round(window.innerHeight * 0.45),
                                                           left: 60, right: side ? (EMBED ? 320 : 410) : 60 }, maxZoom: 17, duration: 700 });
    }
    function rsClear() {
      rs.set = null; rs.bounds = null;
      rsChip.hidden = true;
      if (map.getSource("rs-points")) map.getSource("rs-points").setData(EMPTY_FC);
      if (map.getLayer("rs-fill")) map.setFilter("rs-fill", ["==", ["get", "id"], ""]);
      if (map.getLayer("rs-line")) map.setFilter("rs-line", ["==", ["get", "id"], ""]);
      var u = new URL(location.href); u.searchParams.delete("s"); history.replaceState(null, "", u.toString());
    }
    document.getElementById("rsFit").addEventListener("click", rsFit);
    document.getElementById("rsClear").addEventListener("click", rsClear);
    function showResultSet(set) {
      rs.set = set;
      var ids = [], feats = [], b = null;
      set.rows.forEach(function (r, i) {
        ids.push(r.id);
        if (typeof r.lat !== "number" || typeof r.lng !== "number") return;
        feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [r.lng, r.lat] },
                     properties: { id: r.id, rank: i + 1 } });
        b = b ? [Math.min(b[0], r.lng), Math.min(b[1], r.lat), Math.max(b[2], r.lng), Math.max(b[3], r.lat)]
              : [r.lng, r.lat, r.lng, r.lat];
      });
      // Outlines once the parcel tiles show (z13+), numbered dots at any zoom.
      if (!map.getSource("rs-points")) {
        map.addSource("rs-points", { type: "geojson", data: EMPTY_FC, promoteId: "id" });
        map.addLayer({ id: "rs-fill", type: "fill", source: "parcels", "source-layer": "parcels",
                       filter: ["==", ["get", "id"], ""], paint: { "fill-color": "#C05B2E", "fill-opacity": 0.28 } });
        map.addLayer({ id: "rs-line", type: "line", source: "parcels", "source-layer": "parcels",
                       filter: ["==", ["get", "id"], ""], paint: { "line-color": "#C05B2E", "line-width": 2 } });
        map.addLayer({ id: "rs-dots", type: "circle", source: "rs-points",
                       paint: { "circle-color": "#C05B2E", "circle-stroke-color": "#fff", "circle-stroke-width": 1.5,
                                "circle-radius": ["interpolate", ["linear"], ["zoom"],
                                  5, ["case", ["boolean", ["feature-state", "hl"], false], 6, 4],
                                  12, ["case", ["boolean", ["feature-state", "hl"], false], 10, 7],
                                  16, ["case", ["boolean", ["feature-state", "hl"], false], 13, 9]],
                                "circle-opacity": ["interpolate", ["linear"], ["zoom"], 14, 1, 16, 0.35] } });
        map.addLayer({ id: "rs-rank", type: "symbol", source: "rs-points", minzoom: 9,
                       layout: { "text-field": ["to-string", ["get", "rank"]], "text-size": 10, "text-allow-overlap": true,
                                 "text-font": ["Noto Sans Bold"] },
                       paint: { "text-color": "#fff" } });
        map.on("click", "rs-dots", function (e) {
          var f = e.features && e.features[0];
          if (f && map.getZoom() < 14) goToResult(f.properties.id);
        });
        map.on("mousemove", "rs-dots", function (e) {
          map.getCanvas().style.cursor = "pointer";
          var f = e.features && e.features[0];
          rlHover(f ? f.properties.id : null, "map");
        });
        map.on("mouseleave", "rs-dots", function () { map.getCanvas().style.cursor = ""; rlHover(null, "map"); });
      }
      map.getSource("rs-points").setData({ type: "FeatureCollection", features: feats });
      var inIds = ["in", ["get", "id"], ["literal", ids]];
      map.setFilter("rs-fill", inIds);
      map.setFilter("rs-line", inIds);
      rs.bounds = b ? (b[0] === b[2] && b[1] === b[3]
        ? [[b[0] - 0.002, b[1] - 0.0015], [b[2] + 0.002, b[3] + 0.0015]] : [[b[0], b[1]], [b[2], b[3]]]) : null;
      document.getElementById("rsN").textContent = set.rows.length + (set.rows.length === 1 ? " Treffer" : " Treffer");
      document.getElementById("rsQ").textContent = set.summary;
      rsChip.title = set.summary + (set.coverage_note ? "\\n\\n" + set.coverage_note : "");
      rlShow(isWide() ? "a" : "b");
      rsFit();
      if (EMBED) {
        // The chat view's footer carries the credits; keep the map's own
        // attribution folded (the ⓘ button still opens it). MapLibre unfolds
        // it while sources load, so fold it once the map is idle.
        map.once("idle", function () {
          var att = document.querySelector(".maplibregl-ctrl-attrib");
          if (att) att.classList.remove("maplibregl-compact-show");
        });
      }
      toHost({ type: "1sense:ready", count: set.rows.length });
    }

    // ---- Result list prototypes: A docked sidebar, B bottom sheet (cards,
    // expands to a list), C compact list that pops out into a table.
    // Picked with ?ui=a|b|c on a result link; the switcher is only there
    // for choosing the layout.
    var rl = document.getElementById("rl"), rlRows = document.getElementById("rlRows");
    var rlSort = document.getElementById("rlSort"), rlMore = document.getElementById("rlMore");
    var rlTbl = document.getElementById("rlTbl"), rlState = { ui: null, order: "rank", active: null, hl: null, tblKey: null, tblDir: 1 };
    var ASSET_LABEL_RL = { residential: "Wohnen", mixed: "Gemischt", commercial: "Gewerbe", special: "Sondergebiet",
                           public: "Gemeinbedarf", agricultural: "Landwirtschaft", forest: "Wald", other: "Sonstige" };
    function rlSize(m2) {
      if (typeof m2 !== "number") return "–";
      return m2 >= 10000 ? (m2 / 10000).toLocaleString(LOC, { maximumFractionDigits: 1 }) + " ha"
                         : Math.round(m2).toLocaleString(LOC) + " m²";
    }
    function rlEur(v) {
      if (typeof v !== "number") return "–";
      return v >= 1e6 ? (v / 1e6).toLocaleString(LOC, { maximumFractionDigits: 1 }) + " Mio. €"
                      : Math.round(v).toLocaleString(LOC) + " €";
    }
    function rlLoc(r) {
      var g = r.gemarkung && r.gemarkung !== r.municipality ? " · " + r.gemarkung : "";
      return (r.municipality || "Flurstück") + g;
    }
    var RL_SORTS = [
      ["rank", "wie gesucht", null],
      ["size", "Größe", function (r) { return r.size_m2; }],
      ["value", "Bodenwert (geschätzt)", function (r) { return r.est_land_value_eur; }],
      ["brw", "Bodenrichtwert", function (r) { return r.brw_eur_m2; }],
      ["sub", "Umspannwerk, nächstes zuerst", function (r) { return r.sub110_km === null ? null : -r.sub110_km; }],
      ["dist", "Entfernung, nächstes zuerst", function (r) { return r.distance_km === null ? null : -r.distance_km; }]
    ];
    function rlOrdered() {
      var rows = rs.set.rows.map(function (r, i) { return { r: r, rank: i + 1 }; });
      var s = RL_SORTS.filter(function (x) { return x[0] === rlState.order; })[0];
      if (s && s[2]) {
        rows.sort(function (a, b) {
          var va = s[2](a.r), vb = s[2](b.r);
          if (va === null || va === undefined) return 1;
          if (vb === null || vb === undefined) return -1;
          return vb - va;
        });
      }
      return rows;
    }
    function rlRowHtml(x) {
      var r = x.r, crit = [];
      if (typeof r.brw_eur_m2 === "number") crit.push(r.brw_eur_m2.toLocaleString(LOC) + " €/m²");
      if (r.asset_class) crit.push(ASSET_LABEL_RL[r.asset_class] || r.asset_class);
      if (typeof r.sub110_km === "number") crit.push("UW " + r.sub110_km.toLocaleString(LOC) + " km");
      if (typeof r.distance_km === "number") crit.push(r.distance_km.toLocaleString(LOC) + " km entfernt");
      return '<div class="rl-row' + (rlState.active === r.id ? " on" : "") + '" data-id="' + esc(r.id) + '">' +
        '<span class="rl-rank">' + x.rank + "</span>" +
        '<span class="rl-loc">' + esc(rlLoc(r)) + "</span>" +
        '<span class="rl-main">' + rlSize(r.size_m2) + "</span>" +
        '<span class="rl-sub">' + esc(crit.join(" · ") || "Flur " + (r.flur || "–")) + "</span>" +
        '<span class="rl-sub2">' + rlEur(r.est_land_value_eur) + "</span>" +
        '<span class="rl-addr" data-addr="' + esc(r.id) + '">' + esc(addrText(r.id)) + "</span>" +
        (rlState.active === r.id ? '<button type="button" class="rl-open" data-open="' + esc(r.id) + '">Details ›</button>' : "") +
        "</div>";
    }
    function rlRender() {
      if (!rs.set) return;
      rlRows.innerHTML = rlOrdered().map(rlRowHtml).join("");
      var on = rlRows.querySelector(".rl-row.on");
      if (on) on.scrollIntoView({ block: "nearest", inline: "nearest" });
      watchAddresses();
    }

    // Nearest address per visible row: reverse geocoding via Photon
    // (OpenStreetMap), from the browser, only for rows on screen, one at a
    // time. Street and house number only — never a place or business name.
    var addr = {}, addrQueue = [], addrBusy = false, addrObs = null;
    function addrText(id) {
      var a = addr[id];
      return a && a.label ? "nächste Adresse (ca. " + a.dist + " m): " + a.label : "";
    }
    function watchAddresses() {
      if (!("IntersectionObserver" in window)) return;
      if (addrObs) addrObs.disconnect();
      addrObs = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          var id = e.target.getAttribute("data-id");
          if (e.isIntersecting && !(id in addr)) { addr[id] = null; addrQueue.push(id); }
        });
        addrNext();
      }, { root: rl.classList.contains("rl-b") && !rl.classList.contains("open") ? rlRows : null });
      Array.prototype.forEach.call(rlRows.querySelectorAll(".rl-row"), function (el) { addrObs.observe(el); });
    }
    function addrNext() {
      if (addrBusy || !addrQueue.length || !rs.set) return;
      var id = addrQueue.shift();
      var r = rs.set.rows.filter(function (x) { return x.id === id; })[0];
      if (!r || typeof r.lat !== "number") { addrNext(); return; }
      addrBusy = true;
      fetch("https://photon.komoot.io/reverse?lat=" + r.lat.toFixed(5) + "&lon=" + r.lng.toFixed(5) + "&lang=de&limit=1&radius=0.2")
        .then(function (res) { return res.json(); })
        .then(function (d) {
          var f = d && d.features && d.features[0], p = f && f.properties;
          if (p && p.street) {
            var c = f.geometry.coordinates;
            var dist = Math.round(Math.hypot((c[0] - r.lng) * 71500, (c[1] - r.lat) * 111200) / 10) * 10;
            addr[id] = { label: p.street + (p.housenumber ? " " + p.housenumber : "") + (p.postcode ? ", " + p.postcode : ""), dist: Math.max(dist, 10) };
          } else {
            addr[id] = { label: "", dist: 0 };
          }
          var el = rlRows.querySelector('[data-addr="' + id.replace(/"/g, "") + '"]');
          if (el) el.textContent = addrText(id);
        })
        .catch(function () { addr[id] = { label: "", dist: 0 }; })
        .then(function () { addrBusy = false; setTimeout(addrNext, 150); });
    }

    // Two states in one place: opening a parcel hides the list behind it,
    // closing it (or "Zurück") brings the list back.
    var rsNav = document.getElementById("rsNav");
    function rsOrderIds() { return rs.set ? rlOrdered().map(function (x) { return x.r.id; }) : []; }
    function rsNavUpdate() {
      var on = document.body.classList.contains("rs-mode") && rs.set;
      rsNav.hidden = !on;
      if (!on) return;
      var ids = rsOrderIds(), i = ids.indexOf(state.selectedId);
      document.getElementById("rsBackN").textContent = ids.length;
      document.getElementById("rsStep").hidden = i < 0;
      document.getElementById("rsStep").style.display = i < 0 ? "none" : "";
      document.getElementById("rsPos").textContent = (i + 1) + " / " + ids.length;
      document.getElementById("rsPrev").disabled = i <= 0;
      document.getElementById("rsNext").disabled = i < 0 || i >= ids.length - 1;
      if (i >= 0 && rlState.active !== state.selectedId) rlState.active = state.selectedId;
    }
    document.getElementById("rsBack").addEventListener("click", function () { closePanel(); });
    document.getElementById("rsPrev").addEventListener("click", function () {
      var ids = rsOrderIds(), i = ids.indexOf(state.selectedId);
      if (i > 0) goToResult(ids[i - 1], true);
    });
    document.getElementById("rsNext").addEventListener("click", function () {
      var ids = rsOrderIds(), i = ids.indexOf(state.selectedId);
      if (i >= 0 && i < ids.length - 1) goToResult(ids[i + 1], true);
    });
    new MutationObserver(function () {
      if (!document.body.classList.contains("rs-mode")) return;
      rl.hidden = !panel.hidden;
      if (panel.hidden) rlRender();
      rsNavUpdate();
    }).observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    function rlShow(ui) {
      rlState.ui = ui;
      rsChip.hidden = true;
      rl.className = "card rl rl-" + ui;
      rl.hidden = false;
      document.body.classList.add("has-rl");
      document.getElementById("rlN").textContent = rs.set.rows.length + " Treffer";
      document.getElementById("rlSrc").textContent = rs.set.source.indexOf("mcp") === 0 ? "aus der Chat-Suche" : "";
      document.getElementById("rlQ").textContent = rs.set.summary;
      // Coverage stays honest but short: two lines, click for the full note.
      var cov = document.getElementById("rlCov");
      cov.textContent = rs.set.coverage_note ? "Abdeckung und Hinweise: " + rs.set.coverage_note : "";
      cov.title = "Klicken für den ganzen Hinweis";
      cov.onclick = function () { cov.classList.toggle("open"); };
      var has = function (k) { return rs.set.rows.some(function (r) { return typeof r[k] === "number"; }); };
      rlSort.innerHTML = RL_SORTS.filter(function (x) {
        return x[0] === "rank" || x[0] === "size" || (x[0] === "value" && has("est_land_value_eur")) ||
               (x[0] === "brw" && has("brw_eur_m2")) || (x[0] === "sub" && has("sub110_km")) ||
               (x[0] === "dist" && has("distance_km"));
      }).map(function (x) { return '<option value="' + x[0] + '">' + x[1] + "</option>"; }).join("");
      rlSort.value = rlState.order;
      rlMore.textContent = ui === "b" ? "Aufklappen ▲" : "⤢ Tabelle";
      document.body.classList.add("rs-mode");
      if (!panel.hidden) rl.hidden = true;  // a parcel is open: the list waits behind it
      rlRender();
      rsNavUpdate();
    }
    function rlHover(id, from) {
      if (rlState.hl && map.getSource("rs-points")) map.setFeatureState({ source: "rs-points", id: rlState.hl }, { hl: false });
      rlState.hl = id;
      if (id && map.getSource("rs-points")) map.setFeatureState({ source: "rs-points", id: id }, { hl: true });
      if (from === "map") {
        Array.prototype.forEach.call(rlRows.querySelectorAll(".rl-row"), function (el) {
          var on = el.getAttribute("data-id") === id;
          el.classList.toggle("hl", on);
          if (on) el.scrollIntoView({ block: "nearest", inline: "nearest" });
        });
      }
    }
    // In the list a single click shows the parcel on the map and keeps the
    // list; a double click (or "Details") opens the Flurstück panel.
    function rsListMode() { return document.body.classList.contains("rs-mode") && panel.hidden && !!rs.set; }
    function rsPick(id) {
      if (map.getLayer("parcel-selected")) map.setFilter("parcel-selected", ["==", ["get", "id"], id]);
      var inSet = rs.set && rs.set.rows.some(function (x) { return x.id === id; });
      rlMark(inSet ? id : null);
    }
    // Mark the selected row in place (no re-render, so a double click on it
    // still reaches the same element).
    function rlMark(id) {
      rlState.active = id;
      Array.prototype.forEach.call(rlRows.querySelectorAll(".rl-row"), function (el) {
        var on = el.getAttribute("data-id") === id;
        el.classList.toggle("on", on);
        var btn = el.querySelector(".rl-open");
        if (on && !btn) {
          btn = document.createElement("button");
          btn.type = "button"; btn.className = "rl-open"; btn.textContent = "Details ›";
          btn.setAttribute("data-open", id);
          el.appendChild(btn);
        } else if (!on && btn) {
          btn.remove();
        }
        if (on) el.scrollIntoView({ block: "nearest", inline: "nearest" });
      });
    }
    function goToResult(id, open) {
      var r = rs.set && rs.set.rows.filter(function (x) { return x.id === id; })[0];
      if (!r || typeof r.lat !== "number") return;
      rlMark(id);
      var wide = isWide();
      // Zoom to the parcel's size: a 9 ha site needs z15, a house plot z18.
      var side = Math.sqrt(r.size_m2 || 1000);
      var z = Math.max(14, Math.min(18, 18 - Math.log(side / 40) / Math.LN2));
      map.flyTo({ center: [r.lng, r.lat], zoom: z, duration: 900,
                  offset: [wide ? (EMBED ? -155 : -192) : 0, wide ? 0 : -140] });
      map.once("idle", function () { if (open) selectParcel(id); else rsPick(id); });
    }
    rlRows.addEventListener("click", function (e) {
      var btn = e.target.closest(".rl-open");
      if (btn) { e.stopPropagation(); goToResult(btn.getAttribute("data-open"), true); return; }
      var row = e.target.closest(".rl-row");
      if (row && rlState.active !== row.getAttribute("data-id")) goToResult(row.getAttribute("data-id"), false);
    });
    rlRows.addEventListener("dblclick", function (e) {
      var row = e.target.closest(".rl-row");
      if (row) goToResult(row.getAttribute("data-id"), true);
    });
    map.on("dblclick", function (e) {
      if (!rsListMode()) return;
      var pf = map.queryRenderedFeatures(e.point, { layers: ["parcel-fill"] });
      var id = pf.length && pf[0].properties && pf[0].properties.id;
      if (!id) return;
      e.preventDefault();  // no double-click zoom here: open the parcel instead
      selectParcel(id);
    });
    rlRows.addEventListener("mouseover", function (e) {
      var row = e.target.closest(".rl-row");
      rlHover(row ? row.getAttribute("data-id") : null, "list");
    });
    rlRows.addEventListener("mouseleave", function () { rlHover(null, "list"); });
    rlSort.addEventListener("change", function () { rlState.order = rlSort.value; rlRender(); });
    document.getElementById("rlFit").addEventListener("click", rsFit);
    document.getElementById("rlX").addEventListener("click", function () {
      rl.hidden = true;
      document.body.classList.remove("has-rl", "rs-mode");
      rsClear();
      rsNavUpdate();
    });
    rlMore.addEventListener("click", function () {
      if (rlState.ui === "b") { rl.classList.toggle("open"); rlMore.textContent = rl.classList.contains("open") ? "Zuklappen ▼" : "Aufklappen ▲"; }
      else rlTable();
    });
    // C: the whole set as a sortable table.
    var RL_COLS = [
      ["rank", "#", true], ["loc", "Lage", false], ["flur", "Flur", false], ["size_m2", "Fläche", true],
      ["asset_class", "Nutzung (BRW-Zone)", false], ["brw_eur_m2", "BRW €/m²", true],
      ["est_land_value_eur", "Bodenwert gesch.", true], ["bldg_count", "Gebäude", true],
      ["sub110_km", "Umspannwerk km", true], ["distance_km", "Entfernung km", true]
    ];
    function rlTable() {
      var rows = rs.set.rows.map(function (r, i) { return { r: r, rank: i + 1 }; });
      var cols = RL_COLS.filter(function (c) {
        return c[0] === "rank" || c[0] === "loc" || c[0] === "flur" || rows.some(function (x) { return x.r[c[0]] !== null && x.r[c[0]] !== undefined; });
      });
      if (rlState.tblKey) {
        var k = rlState.tblKey;
        rows.sort(function (a, b) {
          var va = k === "rank" ? a.rank : k === "loc" ? rlLoc(a.r) : a.r[k];
          var vb = k === "rank" ? b.rank : k === "loc" ? rlLoc(b.r) : b.r[k];
          if (va === null || va === undefined) return 1;
          if (vb === null || vb === undefined) return -1;
          return (va > vb ? 1 : va < vb ? -1 : 0) * rlState.tblDir;
        });
      }
      var cell = function (x, c) {
        var v = c[0] === "rank" ? x.rank : c[0] === "loc" ? rlLoc(x.r) : x.r[c[0]];
        if (c[0] === "size_m2") v = rlSize(v);
        else if (c[0] === "est_land_value_eur") v = rlEur(v);
        else if (c[0] === "asset_class") v = v ? (ASSET_LABEL_RL[v] || v) : "–";
        else if (typeof v === "number") v = v.toLocaleString(LOC);
        return '<td class="' + (c[2] ? "num" : "") + '">' + esc(v === null || v === undefined ? "–" : String(v)) + "</td>";
      };
      document.getElementById("rlTblT").innerHTML =
        "<thead><tr>" + cols.map(function (c) {
          return '<th class="' + (c[2] ? "num" : "") + '" data-k="' + c[0] + '">' + c[1] +
            (rlState.tblKey === c[0] ? (rlState.tblDir > 0 ? " ▲" : " ▼") : "") + "</th>";
        }).join("") + "</tr></thead><tbody>" +
        rows.map(function (x) { return '<tr data-id="' + esc(x.r.id) + '">' + cols.map(function (c) { return cell(x, c); }).join("") + "</tr>"; }).join("") +
        "</tbody>";
      document.getElementById("rlTblTitle").textContent = rs.set.rows.length + " Treffer · " + rs.set.summary;
      rlTbl.hidden = false;
    }
    document.getElementById("rlTblT").addEventListener("click", function (e) {
      var th = e.target.closest("th");
      if (th) {
        var k = th.getAttribute("data-k");
        rlState.tblDir = rlState.tblKey === k ? -rlState.tblDir : (k === "loc" || k === "rank" ? 1 : -1);
        rlState.tblKey = k;
        rlTable();
        return;
      }
      var tr = e.target.closest("tr[data-id]");
      if (tr) { rlTbl.hidden = true; goToResult(tr.getAttribute("data-id")); }
    });
    document.getElementById("rlTblX").addEventListener("click", function () { rlTbl.hidden = true; });
    ["rsPrint", "rlPrint"].forEach(function (bid) {
      document.getElementById(bid).addEventListener("click", function () {
        var sid = (rs.set && rs.set.id) || new URL(location.href).searchParams.get("s");
        if (sid) window.open("/map/print?s=" + sid, "_blank", "noopener");
      });
    });
    map.on("load", function () {
      var q = new URL(location.href).searchParams;
      var sid = q.get("s"), pid = q.get("p");
      if (sid && /^[0-9A-Za-z]{10}$/.test(sid)) {
        fetch("/map/api/results?s=" + sid)
          .then(function (r) { return r.json(); })
          .then(function (d) {
            if (d && d.ok) { showResultSet(d); return; }
            document.getElementById("rsN").textContent = "Suchergebnis";
            document.getElementById("rsQ").textContent = (d && d.error) || "nicht verfügbar";
            document.getElementById("rsFit").hidden = true;
            rsChip.hidden = false;
          })
          .catch(function () { /* map works without it */ });
      }
      if (pid) {
        // The hash already centres the map on the parcel; open it once tiles are in.
        map.once("idle", function () { selectParcel(pid); });
      }
    });

    // Text search: Claude fills the search fields server-side; the answer is
    // the result set on the map, caveats come as small alerts.
    var toastsEl = document.getElementById("toasts");
    // Server warnings come as "Deutsch / English": show the half for the page language.
    // Decimal numbers and dates in the page language.
    function fmtDec(v) { return Number(v).toLocaleString(LOC, { maximumFractionDigits: 2 }); }
    function fmtDay(iso) {
      var p = String(iso).slice(0, 10).split("-");
      return p.length === 3 ? new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).toLocaleDateString(LOC, { timeZone: "UTC" }) : String(iso);
    }
    function oneLang(s) {
      var i = String(s).search(/ \\/ (?=[A-Z])/);
      if (i < 0) return s;
      return LANG === "en" ? String(s).slice(i + 3) : String(s).slice(0, i);
    }
    function toast(text, warn) {
      var el = document.createElement("div");
      el.className = "toast" + (warn ? " warn" : "");
      el.textContent = String(text).split(" / ")[0];
      var x = document.createElement("button");
      x.type = "button"; x.setAttribute("aria-label", "Schließen"); x.textContent = "×";
      x.addEventListener("click", function () { el.remove(); });
      el.appendChild(x);
      toastsEl.appendChild(el);
      while (toastsEl.children.length > 4) toastsEl.firstChild.remove();
      setTimeout(function () { el.remove(); }, warn ? 14000 : 8000);
    }
    // Search in words: Claude fills the search fields server-side (only when
    // the user picks "Als Suchauftrag ausführen" or the text is clearly one).
    var askBusy = false;
    function askRun(q) {
      q = (q || "").trim();
      if (q.length < 3 || askBusy) return;
      var b = map.getBounds();
      askBusy = true;
      document.querySelector(".topbar").classList.add("busy");
      authHeaders().then(function (h) {
        return fetch("/map/api/ask", {
          method: "POST", headers: Object.assign({ "content-type": "application/json" }, h),
          body: JSON.stringify({ q: q, bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] })
        });
      })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          (d.alerts || []).forEach(function (a) { toast(a, true); });
          if (!d.ok) { toast((d.error && d.error.message) || "Suche nicht möglich.", true); return; }
          (d.warnings || []).forEach(function (w) { toast(oneLang(w.text), w.code !== "value_is_estimate"); });
          if (!d.set_id) { toast("Keine passenden Flurstücke gefunden."); return; }
          return fetch("/map/api/results?s=" + d.set_id).then(function (r) { return r.json(); }).then(function (set) {
            if (!set || !set.ok) { toast("Ergebnis konnte nicht geladen werden.", true); return; }
            var u = new URL(location.href);
            u.searchParams.set("s", d.set_id); u.searchParams.delete("p");
            history.replaceState(null, "", u.pathname + u.search + u.hash);
            showResultSet(set);
          });
        })
        .catch(function () { toast("Suche nicht möglich. Bitte später erneut versuchen.", true); })
        .then(function () { askBusy = false; document.querySelector(".topbar").classList.remove("busy"); });
    }

    // Draggable 360° preview inside the parcel panel. One at a time; it is
    // destroyed when the panel changes or closes (frees its WebGL context).
    var inlinePsv = null;
    function dropInlinePano() {
      if (inlinePsv) { try { inlinePsv.destroy(); } catch (e) { /* already gone */ } inlinePsv = null; }
    }
    function inlinePano(el, im) {
      dropInlinePano();
      loadPsv().then(function (m) {
        if (!document.body.contains(el)) return;
        dropInlinePano();
        inlinePsv = new m.Viewer({
          container: el, panorama: svUrl(im.view), sphereCorrection: { pan: -im.heading * RAD },
          defaultYaw: im.bearing * RAD, defaultPitch: 0, defaultZoomLvl: 0,
          navbar: false, mousewheel: false, loadingTxt: "", loadingImg: null,
          touchmoveTwoFingers: false, moveInertia: true
        });
        inlinePsv.addEventListener("ready", function () { el.classList.add("on"); }, { once: true });
      }).catch(function () { /* the static slice stays */ });
    }

    // ---- In-page street viewer: look around 360° pictures and walk along
    // the photo sequence without leaving the map. Photo Sphere Viewer (MIT)
    // is loaded on first use; pictures load from their publisher.
    var sv = document.getElementById("sv"), svStage = document.getElementById("svStage");
    var svPrev = document.getElementById("svPrev"), svNext = document.getElementById("svNext");
    var svInfo = document.getElementById("svInfo"), svCredit = document.getElementById("svCredit");
    var svTitle = document.getElementById("svTitle");
    var svS = { psv: null, cur: null, target: null, what: "", prev: null, next: null, seq: 0, marker: null, yaw: null };
    var RAD = Math.PI / 180, psvLoad = null;
    function loadPsv() {
      if (!psvLoad) {
        var l = document.createElement("link");
        l.rel = "stylesheet";
        l.href = "https://cdn.jsdelivr.net/npm/@photo-sphere-viewer/core@5.15.1/index.css";
        document.head.appendChild(l);
        psvLoad = import("@photo-sphere-viewer/core");
      }
      return psvLoad;
    }
    function svUrl(u) { return /^https:\\/\\//.test(String(u)) ? String(u) : ""; }
    function openStreetViewer(im, target, what) {
      svS.target = target; svS.what = what; svS.yaw = null;
      sv.hidden = false;
      svTitle.textContent = "Straßenansicht · Blick zum " + what;
      showPic(im, null);
      if (im.pic) loadNav(im.pic);
    }
    function loadNav(pic, step) {
      var seq = ++svS.seq;
      if (step) { svInfo.textContent = "Lade …"; svPrev.disabled = svNext.disabled = true; }
      var t = svS.target;
      fetch("/map/api/streetview/pic?col=" + encodeURIComponent(pic.col) + "&id=" + encodeURIComponent(pic.id) +
            "&lat=" + t.lat.toFixed(5) + "&lng=" + t.lng.toFixed(5))
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (seq !== svS.seq || sv.hidden) return;
          if (!d || !d.ok) { svInfo.textContent = "Dieses Bild ist nicht verfügbar."; return; }
          showPic(d.image, { prev: d.prev, next: d.next });
        })
        .catch(function () { if (seq === svS.seq) svInfo.textContent = "Bild konnte nicht geladen werden."; });
    }
    function step(dir) {
      var id = dir < 0 ? svS.prev : svS.next;
      if (!id || !svS.cur || !svS.cur.pic) return;
      // Each new spot turns towards the parcel/building again.
      loadNav({ col: svS.cur.pic.col, id: id }, true);
    }
    function showPic(im, nav) {
      var same = svS.cur && svS.cur.pic && im.pic && svS.cur.pic.id === im.pic.id;
      svS.cur = im;
      svS.prev = nav && nav.prev; svS.next = nav && nav.next;
      svPrev.disabled = !svS.prev; svNext.disabled = !svS.next;
      svPrev.hidden = svNext.hidden = !im.pic;
      var dist = "ca. " + im.distance_m + " m vom " + (svS.what === "Gebäude" ? "Gebäude" : "Flurstück");
      svInfo.textContent = (im.kind === "pano" ? "360° · ziehen zum Umsehen · " : "") + dist +
        (im.taken ? " · " + fmtDay(im.taken) : "");
      svCredit.innerHTML = "Quelle: " + '<a href="' + esc(svUrl(im.page)).replace(/"/g, "&quot;") +
        '" target="_blank" rel="noopener">' + esc(im.source) + "</a> (Urheber auf der Bildseite), " +
        '<a href="' + esc(svUrl(im.license_url)).replace(/"/g, "&quot;") + '" target="_blank" rel="noopener">' +
        esc(licenseName(im.license)) + "</a>. Gesichter und Kennzeichen macht der Anbieter unkenntlich.";
      placeCamera(im);
      if (same) return;  // only the neighbours arrived
      if (im.kind === "pano" && im.heading !== null && svUrl(im.view)) {
        var yaw = (svS.yaw !== null ? svS.yaw : im.bearing) * RAD;
        // sphereCorrection turns the picture so that viewer yaw = compass
        // bearing (image centre = camera heading).
        var corr = { pan: -im.heading * RAD };
        loadPsv().then(function (m) {
          if (sv.hidden || !svS.cur || svS.cur.view !== im.view) return;  // a different photo was chosen meanwhile
          if (!svS.psv) {
            svStage.innerHTML = "";
            svS.psv = new m.Viewer({
              container: svStage, panorama: svUrl(im.view), sphereCorrection: corr,
              defaultYaw: yaw, defaultPitch: 0, defaultZoomLvl: 10,
              navbar: ["zoom", "fullscreen"], loadingTxt: "Lade 360°-Bild …", mousewheelCtrlKey: false,
              lang: { zoom: "Zoom", zoomOut: "Verkleinern", zoomIn: "Vergrößern", fullscreen: "Vollbild",
                      loadError: "Bild konnte nicht geladen werden" }
            });
            svS.psv.addEventListener("position-updated", function (e) { turnCamera(e.position.yaw / RAD); });
          } else {
            svS.psv.setPanorama(svUrl(im.view), { sphereCorrection: corr, position: { yaw: yaw, pitch: 0 },
                                                  transition: 500, showLoader: true });
          }
          turnCamera(yaw / RAD);
        }).catch(function () {
          svStage.innerHTML = '<div class="sv-msg">Der 360°-Viewer konnte nicht geladen werden.</div>';
        });
      } else {
        if (svS.psv) { svS.psv.destroy(); svS.psv = null; }
        svStage.innerHTML = '<img alt="Straßenbild" referrerpolicy="no-referrer">';
        svStage.firstChild.src = svUrl(im.view || im.thumb);
        turnCamera(im.heading);
      }
    }
    // Camera position and view direction on the map.
    function placeCamera(im) {
      if (!svS.marker) {
        var el = document.createElement("div");
        el.className = "sv-me";
        el.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">' +
          '<path d="M11 1 L15 9 L7 9 Z" fill="#C05B2E"/><circle cx="11" cy="13" r="5" fill="#C05B2E" stroke="#fff" stroke-width="2"/></svg>';
        svS.marker = new maplibregl.Marker({ element: el, rotationAlignment: "map", pitchAlignment: "map" });
      }
      if (typeof im.lng !== "number" || typeof im.lat !== "number") return;
      svS.marker.setLngLat([im.lng, im.lat]).addTo(map);
      if (window.innerWidth > 1000) {
        // Centre the camera in the strip of map between viewer and panel.
        var left = sv.getBoundingClientRect().right, right = panel.hidden ? window.innerWidth : panel.getBoundingClientRect().left;
        var mid = (left + right) / 2 - window.innerWidth / 2;
        map.easeTo({ center: [im.lng, im.lat], offset: [mid, 0], zoom: Math.max(map.getZoom(), 17), duration: 500 });
      }
    }
    function turnCamera(deg) {
      if (svS.marker && deg !== null && deg !== undefined) svS.marker.setRotation(deg);
    }
    function closeStreetViewer() {
      sv.hidden = true;
      svS.seq++;
      if (svS.psv) { svS.psv.destroy(); svS.psv = null; }
      svStage.innerHTML = "";
      if (svS.marker) svS.marker.remove();
    }
    document.getElementById("svClose").addEventListener("click", closeStreetViewer);
    svPrev.addEventListener("click", function () { step(-1); });
    svNext.addEventListener("click", function () { step(1); });
    document.addEventListener("keydown", function (e) {
      if (sv.hidden) return;
      if (e.key === "Escape") closeStreetViewer();
      else if (e.key === "PageDown" || (e.key === "ArrowUp" && e.altKey)) step(1);
      else if (e.key === "PageUp" || (e.key === "ArrowDown" && e.altKey)) step(-1);
    });

    // Baugebietstypen (BauNVO) for the Festsetzungen rows.
    var ART = {
      WR: "Reines Wohngebiet", WA: "Allgemeines Wohngebiet", WB: "Besonderes Wohngebiet",
      WS: "Kleinsiedlungsgebiet", MD: "Dorfgebiet", MI: "Mischgebiet", MU: "Urbanes Gebiet",
      MK: "Kerngebiet", GE: "Gewerbegebiet", GI: "Industriegebiet", SO: "Sondergebiet"
    };
    function zoningHtml(data) {
      var z = data.zoning;
      if (!z) return "";
      var out = '<div class="f-group" style="margin-top:10px"><div class="f-label">Bauleitplanung</div>';
      if (!z.plans || !z.plans.length) {
        out += '<dl class="facts">' +
          factRow("B-Plan", "keine offenen Plandaten an diesem Punkt") + "</dl>" +
          '<div class="panel-note" style="margin-top:4px">Kein Treffer heißt nicht, dass kein Plan existiert – ' +
          "nicht alle Länder und Kommunen veröffentlichen Bauleitpläne als offene Daten.</div></div>";
        return out;
      }
      var fs = z.festsetzungen || [];
      z.plans.forEach(function (plan) {
        out += '<dl class="facts">';
        var label = plan.plan_type === "FP" ? "F-Plan" : "B-Plan";
        out += factRow(label, plan.name ? esc(plan.name) : "ohne Namen in der Quelle");
        if (plan.status) out += factRow("Status", esc(plan.status));
        if (plan.stichtag) out += factRow("Rechtskraft", esc(plan.stichtag));
        var planZones = fs.filter(function (zo) { return zo.plan_id === plan.plan_id; });
        planZones.forEach(function (zo) {
          if (zo.art_der_nutzung) {
            out += factRow("Art der Nutzung",
              esc(zo.art_der_nutzung) + (ART[zo.art_der_nutzung] ? " · " + ART[zo.art_der_nutzung] : ""));
          } else if (zo.allg_nutzung) {
            out += factRow("Art der Nutzung", esc(zo.allg_nutzung));
          }
          if (zo.grz !== null && zo.grz !== undefined) out += factRow("GRZ", fmtDec(zo.grz));
          if (zo.gfz !== null && zo.gfz !== undefined) out += factRow("GFZ", fmtDec(zo.gfz));
          if (zo.max_floors !== null && zo.max_floors !== undefined) {
            out += factRow("Vollgeschosse", String(zo.max_floors));
          }
        });
        if (plan.level === "boundary") {
          out += factRow("Inhalt", "nicht offen digitalisiert");
        }
        out += "</dl>";
        if (plan.link && /^https?:\\/\\//i.test(plan.link)) {
          out += '<div class="panel-note" style="margin-top:2px"><a href="' + esc(plan.link).replace(/"/g, "&quot;") +
            '" target="_blank" rel="noopener">Plan ansehen</a>' +
            (plan.source ? " · " + esc(plan.source) : "") + "</div>";
        } else if (plan.source) {
          out += '<div class="panel-note" style="margin-top:2px">' + esc(plan.source) + "</div>";
        }
      });
      out += "</div>";
      return out;
    }

    function pctText(v) { return v ? v + " % der Fläche" : "nicht betroffen"; }
    function sitingHtml(data, p) {
      if (!SITING) return "";
      var si = data.siting;
      var out = '<div class="f-group" style="margin-top:10px"><div class="f-label">Netz &amp; Standort</div><dl class="facts">';
      if (si && si.substations) {
        var n = si.substations.nearest_km;
        ["110", "220", "380"].forEach(function (k) {
          var v = n[k + "kv"];
          out += factRow("Umspannwerk ≥ " + k + " kV", v === null || v === undefined ? "–" : v.toLocaleString(LOC) + " km");
        });
      }
      if (si && si.constraints_pct) {
        var c = si.constraints_pct;
        out += factRow("Naturschutz / Natura 2000", pctText(Math.max(c.protected, c.natura2000)));
        out += factRow("Landschaftsschutz", pctText(c.landscape_protection));
        out += factRow("Wasserschutzgebiet", pctText(c.water_protection));
        out += factRow("Überschwemmungsgebiet", pctText(c.flood));
      }
      if (si && si.generation_within_10km_mw) {
        var g = si.generation_within_10km_mw;
        out += factRow("Erzeugung ≤ 10 km", "Wind " + Math.round(g.wind) + " · PV " + Math.round(g.solar) +
          " · sonst. " + Math.round(g.other) + " MW");
      }
      if (!si) {
        // Small parcels carry no siting data: one line, no operator note.
        return out + factRow("Standortdaten", "für Flurstücke ab 0,5 ha") + "</dl></div>";
      }
      out += "</dl>";
      var tso = data.tso || {};
      var links = Object.keys(tso.links || {}).map(function (k) {
        return '<a href="' + tso.links[k] + '" target="_blank" rel="noopener">' + esc(k) +
          (tso.likely === k ? " (voraussichtlich zuständig)" : "") + "</a>";
      }).join(" · ");
      out += '<div class="panel-note" style="margin-top:6px">Freie Netzanschlusskapazität ist nicht öffentlich – ' +
        "Anfrage beim Übertragungsnetzbetreiber: " + links +
        "; unter 110 kV beim örtlichen Verteilnetzbetreiber. Umspannwerke © OpenStreetMap-Mitwirkende (ODbL); " +
        "Schutzgebiete © BfN (nicht für Planungszwecke); Wasserschutz/Hochwasser © WasserBLIcK/BfG und Länder; " +
        "Erzeugung © Bundesnetzagentur (MaStR).</div></div>";
      return out;
    }

    // ---- Search bar: Flurstückskennzeichen and our Gemeinde/Gemarkung index
    // (/map/api/places), addresses via Photon (OpenStreetMap; requests go
    // from the browser to photon.komoot.io).
    var sInput = document.getElementById("searchInput");
    var sList = document.getElementById("searchList");
    var sTimer = null, sSeq = 0, sItems = [], sActive = -1, sMarker = null;
    var KIND_LABEL = { parcel: "Flurstück", gemeinde: "Gemeinde", gemarkung: "Gemarkung", plz: "PLZ",
                       house: "Adresse", street: "Straße", locality: "Ort", district: "Ortsteil",
                       city: "Ort", county: "Kreis", other: "Ort" };
    function photonHit(f) {
      var p = f.properties || {};
      var street = p.street ? p.street + (p.housenumber ? " " + p.housenumber : "") : null;
      var label = p.type === "house" && street ? street : (p.name || street || "");
      var ctx = [p.postcode, p.city || p.county, p.type === "house" ? null : p.state]
        .filter(Boolean).join(" ");
      var e = p.extent; // [minLon, maxLat, maxLon, minLat]
      return { kind: p.type || "other", label: label, context: ctx, osm: true,
               center: f.geometry && f.geometry.coordinates,
               bbox: e && e.length === 4 ? [e[0], e[3], e[2], e[1]] : null };
    }
    // Which way a typed text goes, decided locally (no model call):
    //   "sentence"  – search criteria (sizes, values, uses, "ab"/"bis" …): the
    //                 Suchauftrag row comes first
    //   "place"     – postcode, parcel id, or a short name: places only, with
    //                 the Suchauftrag row last when it has several words
    var CRITERIA = /(\\d\\s*(ha|hektar|m²|m2|qm|km|kv|€|eur|euro|mio)\\b)|\\b(ab|bis|über|unter|mind(estens)?|max(imal)?|größer|kleiner|zwischen|brw|bodenrichtwert|bodenwert|nutzung|parkpl\\w*|parkfl\\w*|gewerbe\\w*|industrie\\w*|lager\\w*|logistik|wohn\\w*|unbebaut\\w*|bebaut\\w*|leer\\w*|freifl\\w*|acker\\w*|grünland|landwirt\\w*|wald\\w*|hofstelle\\w*|flächen?|grundstück\\w*|flurstücke|zusammenhängend\\w*|areal\\w*|umspannwerk\\w*|netzanschluss|schutzgebiet\\w*|rechenzentr\\w*|solar\\w*|photovoltaik|einzelhandel|handel|büro\\w*|größte\\w*|teuerste\\w*|günstig\\w*|eigentümer\\w*|baurecht|bebauungsplan|from|over|under|at least|between|near|within|vacant|industrial|commercial|residential|logistics|warehouse|car parks?|parking|substation|plots?|land|sites?|largest|cheapest)\\b/i;
    function queryKind(q) {
      var t = q.trim();
      if (/^\\d{5}(\\s+\\S+)?$/.test(t) || (t.match(/\\d/g) || []).length >= 10) return "place";
      if (CRITERIA.test(t)) return "sentence";
      return t.split(/\\s+/).length >= 5 ? "sentence" : "place";
    }
    function askItem(q) { return { kind: "ask", label: q }; }
    function runSearch() {
      var q = sInput.value.trim();
      var seq = ++sSeq;
      if (q.length < 2) { renderSuggestions([], false, q); return; }
      var ours = [], osm = [], pending = 2;
      function done() {
        if (seq !== sSeq) return;
        var names = {};
        ours.forEach(function (h) {
          if (h.kind === "gemeinde" || h.kind === "plz") names[h.label.toLowerCase()] = 1;
        });
        var seen = {};
        var extra = osm.filter(function (h) {
          // OSM often has an address twice (entrance node + building).
          var k = h.label + "|" + h.context;
          if (!h.label || seen[k]) return false;
          seen[k] = 1;
          if (names[h.label.toLowerCase()] && h.kind !== "house" && h.kind !== "street") return false;
          return true;
        });
        var places = ours.concat(extra), kind = queryKind(q), words = q.split(/\\s+/).length;
        var items = kind === "sentence" ? [askItem(q)].concat(places)
          : words >= 2 && q.length >= 6 ? places.concat([askItem(q)]) : places;
        renderSuggestions(items, pending > 0, q);
      }
      done();  // the Suchauftrag row (if any) shows at once; places follow
      fetch("/map/api/places?q=" + encodeURIComponent(q))
        .then(function (r) { return r.json(); })
        .then(function (d) { ours = d.results || []; })
        .catch(function () {})
        .then(function () { pending--; done(); });
      var digits = (q.match(/\\d/g) || []).length;
      if (digits >= 10) { pending--; return; }
      fetch("https://photon.komoot.io/api/?q=" + encodeURIComponent(q) +
            "&lang=de&limit=6&bbox=5.8,47.2,15.1,55.1")
        .then(function (r) { return r.json(); })
        .then(function (d) {
          osm = (d.features || []).filter(function (f) {
            return !f.properties || !f.properties.countrycode || f.properties.countrycode === "DE";
          }).map(photonHit);
        })
        .catch(function () {})
        .then(function () { pending--; done(); });
    }
    function renderSuggestions(items, loading, q) {
      sItems = items;
      sActive = items.length ? 0 : -1;
      if (!q || q.length < 2) {
        sList.hidden = true;
        sInput.setAttribute("aria-expanded", "false");
        return;
      }
      var html = items.map(function (h, i) {
        if (h.kind === "ask") {
          return '<li class="s-item s-ask' + (i === sActive ? " active" : "") + '" role="option" data-i="' + i + '">' +
            '<div class="s-main"><div class="s-label">Als Suchauftrag ausführen</div><div class="s-ctx">' + (LANG === "en" ? "“" : "„") + esc(h.label) +
            (LANG === "en" ? "”" : "“") + '</div></div><span class="s-kind">Suche in Worten</span></li>';
        }
        var label = h.kind === "parcel" ? formatId(h.id)
          : h.kind === "plz" ? h.label + " — " + h.context : h.label;
        var ctx = h.kind === "plz" ? "" : h.context;
        return '<li class="s-item' + (i === sActive ? " active" : "") + '" role="option" data-i="' + i + '">' +
          '<div class="s-main"><div class="s-label">' + esc(label) + "</div>" +
          (ctx ? '<div class="s-ctx">' + esc(ctx) + "</div>" : "") + "</div>" +
          '<span class="s-kind">' + esc(KIND_LABEL[h.kind] || "Ort") + "</span></li>";
      }).join("");
      if (!items.length) html = '<li class="s-empty">' + (loading ? "Suche …" : "Nichts gefunden.") + "</li>";
      else if (loading && !items.some(function (h) { return h.kind !== "ask"; })) html += '<li class="s-empty">Orte werden gesucht …</li>';
      if (items.some(function (h) { return h.osm; })) {
        html += '<li class="s-foot">Adressen: Photon · © <a href="https://www.openstreetmap.org/copyright" ' +
          'target="_blank" rel="noopener">OpenStreetMap</a>-Mitwirkende</li>';
      }
      sList.innerHTML = html;
      sList.hidden = false;
      sInput.setAttribute("aria-expanded", "true");
    }
    function closeSuggestions() {
      sList.hidden = true;
      sInput.setAttribute("aria-expanded", "false");
    }
    function chooseSuggestion(h) {
      if (!h) return;
      closeSuggestions();
      if (h.kind === "ask") { sInput.blur(); askRun(h.label); return; }
      sInput.value = h.kind === "parcel" ? formatId(h.id)
        : h.kind === "plz" ? h.label + " " + h.context : h.label + (h.context ? ", " + h.context : "");
      sInput.blur();
      if (sMarker) { sMarker.remove(); sMarker = null; }
      if (h.kind === "parcel") {
        map.flyTo({ center: h.center, zoom: 18 });
        map.once("moveend", function () { selectParcel(h.id); });
        return;
      }
      // Any place can be the centre of a radius search; a postcode starts one.
      var c = h.center || (h.bbox ? [(h.bbox[0] + h.bbox[2]) / 2, (h.bbox[1] + h.bbox[3]) / 2] : null);
      if (c) offerRadius(c, h.kind === "plz" ? h.label + " " + h.context : h.label);
      if (h.kind === "plz") { setRadius(state.radius ? state.radius.km : 5); return; }
      if (state.radius) { setRadius(state.radius.km); return; }
      if (h.bbox && h.kind !== "house") {
        map.fitBounds([[h.bbox[0], h.bbox[1]], [h.bbox[2], h.bbox[3]]], { padding: 50, maxZoom: 17 });
        return;
      }
      if (!h.center) return;
      sMarker = new maplibregl.Marker({ color: "#C05B2E" }).setLngLat(h.center).addTo(map);
      map.flyTo({ center: h.center, zoom: h.kind === "house" ? 18 : 16 });
      if (h.kind === "house") {
        // Open the parcel the address point lies on, once its tiles are drawn.
        map.once("idle", function () {
          if (!state.parcels || !map.getLayer("parcel-fill")) return;
          var pf = map.queryRenderedFeatures(map.project(h.center), { layers: ["parcel-fill"] });
          if (pf.length && pf[0].properties && pf[0].properties.id) selectParcel(pf[0].properties.id);
        });
      }
    }
    sInput.addEventListener("input", function () {
      clearTimeout(sTimer);
      sTimer = setTimeout(runSearch, 250);
    });
    sInput.addEventListener("focus", function () {
      if (sItems.length && sInput.value.trim().length >= 2) sList.hidden = false;
    });
    sInput.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!sItems.length) return;
        e.preventDefault();
        sActive = (sActive + (e.key === "ArrowDown" ? 1 : sItems.length - 1)) % sItems.length;
        Array.prototype.forEach.call(sList.querySelectorAll(".s-item"), function (li, i) {
          li.classList.toggle("active", i === sActive);
        });
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (sItems.length) { chooseSuggestion(sItems[Math.max(sActive, 0)]); return; }
        // Nothing listed yet: a clear search in words runs right away.
        if (queryKind(sInput.value) === "sentence") { clearTimeout(sTimer); closeSuggestions(); sInput.blur(); askRun(sInput.value); return; }
        clearTimeout(sTimer);
        runSearch();
      } else if (e.key === "Escape") {
        e.stopPropagation();
        closeSuggestions();
      }
    });
    sList.addEventListener("mousedown", function (e) {
      var li = e.target.closest(".s-item");
      if (!li) return;
      e.preventDefault(); // keep focus so blur does not close the list first
      chooseSuggestion(sItems[Number(li.getAttribute("data-i"))]);
    });
    sInput.addEventListener("blur", function () { setTimeout(function () { closeSuggestions(); railMark(); }, 150); });
    sInput.addEventListener("focus", function () { railMark(); });

    // ---- Umkreissuche: circle around the chosen place; the filter card's
    // results come from /map/api/search with center + radius_km.
    var radiusBar = document.getElementById("radiusBar");
    var radiusLabel = document.getElementById("radiusLabel");
    var radiusPick = null;
    function offerRadius(center, label) {
      radiusPick = { center: center, label: label };
      radiusLabel.textContent = "Umkreis um " + label;
      radiusBar.hidden = false;
      showRadiusValue(state.radius ? state.radius.km : 5);
    }
    // Slider 0..1000 on a log scale: 1 km .. 200 km, fine steps at the low end.
    var radiusRange = document.getElementById("radiusRange");
    var radiusVal = document.getElementById("radiusVal");
    var radiusNote = document.getElementById("radiusNote");
    var R_MAX = 200, R_WIDE = 25;
    function sliderToKm(v) {
      var km = Math.pow(R_MAX, v / 1000);
      return km < 10 ? Math.round(km * 2) / 2 : Math.round(km);
    }
    function kmToSlider(km) { return Math.round(Math.log(Math.max(km, 1)) / Math.log(R_MAX) * 1000); }
    function fmtKm(km) { return km.toLocaleString(LOC, { maximumFractionDigits: 1 }) + " km"; }
    function showRadiusValue(km) {
      radiusRange.value = String(kmToSlider(km));
      radiusVal.textContent = fmtKm(km);
      radiusRange.setAttribute("aria-valuetext", fmtKm(km));
      radiusNote.hidden = km <= R_WIDE;
    }
    function circleFeature(center, km) {
      var dLat = km / 110.574, dLng = km / (111.32 * Math.cos(center[1] * Math.PI / 180)), ring = [];
      for (var i = 0; i <= 72; i++) {
        var a = (i / 72) * 2 * Math.PI;
        ring.push([center[0] + dLng * Math.cos(a), center[1] + dLat * Math.sin(a)]);
      }
      return { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } };
    }
    function ensureRadiusLayers() {
      if (map.getSource("radius")) return;
      map.addSource("radius", { type: "geojson", data: EMPTY_FC });
      map.addLayer({ id: "radius-fill", type: "fill", source: "radius",
                     paint: { "fill-color": "#C05B2E", "fill-opacity": 0.05 } });
      map.addLayer({ id: "radius-line", type: "line", source: "radius",
                     paint: { "line-color": "#C05B2E", "line-width": 1.6, "line-dasharray": [3, 2] } });
    }
    function setRadius(km) {
      if (!radiusPick) return;
      state.radius = { center: radiusPick.center, km: km };
      ensureRadiusLayers();
      map.getSource("radius").setData(circleFeature(radiusPick.center, km));
      var dLat = km / 110.574, dLng = km / (111.32 * Math.cos(radiusPick.center[1] * Math.PI / 180));
      map.fitBounds([[radiusPick.center[0] - dLng, radiusPick.center[1] - dLat],
                     [radiusPick.center[0] + dLng, radiusPick.center[1] + dLat]], { padding: 40, maxZoom: 16 });
      if (!fSort.querySelector('option[value="d"]')) {
        var o = document.createElement("option");
        o.value = "d";
        o.textContent = "Entfernung, nächstes zuerst";
        fSort.insertBefore(o, fSort.firstChild);
      }
      // Over 25 km only nearest-first scales (the API enforces it too).
      Array.prototype.forEach.call(fSort.options, function (o) { o.disabled = km > R_WIDE && o.value !== "d"; });
      fSort.value = "d";
      showRadiusValue(km);
      filtersEl.hidden = false;
      chipFilter.classList.add("active");
      applyFilters();
    }
    function clearRadius() {
      state.radius = null;
      radiusPick = null;
      radiusBar.hidden = true;
      if (map.getSource("radius")) map.getSource("radius").setData(EMPTY_FC);
      var o = fSort.querySelector('option[value="d"]');
      if (o) { if (fSort.value === "d") fSort.value = "v"; o.remove(); }
      Array.prototype.forEach.call(fSort.options, function (x) { x.disabled = false; });
      applyFilters();
    }
    // Dragging previews the circle; releasing runs the search.
    radiusRange.addEventListener("input", function () {
      var km = sliderToKm(Number(radiusRange.value));
      radiusVal.textContent = fmtKm(km);
      radiusNote.hidden = km <= R_WIDE;
      if (radiusPick && map.getSource("radius")) {
        map.getSource("radius").setData(circleFeature(radiusPick.center, km));
      }
    });
    radiusRange.addEventListener("change", function () {
      setRadius(sliderToKm(Number(radiusRange.value)));
    });
    document.getElementById("radiusClear").addEventListener("click", clearRadius);

    document.getElementById("panelClose").addEventListener("click", closePanel);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closePanel();
    });
    // Language (Konto panel): reloads the page in the chosen language.
    document.querySelectorAll(".lang-row .seg-btn").forEach(function (b) {
      b.classList.toggle("active", b.getAttribute("data-lang") === LANG);
      b.addEventListener("click", function () { if (b.getAttribute("data-lang") !== LANG) setLang(b.getAttribute("data-lang")); });
    });
    // Accounts (Clerk). Without a publishable key nothing below shows and
    // every request stays anonymous.
    var CLERK_PK = "${pk}";
    var acct = { saved: { searches: [], parcels: [], filters: [] }, parcelIds: {} };
    function signedIn() { return !!(window.Clerk && window.Clerk.isSignedIn); }
    function authHeaders() {
      if (!signedIn() || !window.Clerk.session) return Promise.resolve({});
      return window.Clerk.session.getToken().then(function (t) { return t ? { authorization: "Bearer " + t } : {}; })
        .catch(function () { return {}; });
    }
    function acctFetch(url, opts) {
      return authHeaders().then(function (h) {
        opts = opts || {};
        opts.headers = Object.assign({ "content-type": "application/json" }, opts.headers || {}, h);
        return fetch(url, opts).then(function (r) { return r.json(); });
      });
    }
    function acctPanelState(id) {
      var btn = document.getElementById("panelSave");
      if (!CLERK_PK) return;
      btn.hidden = false;
      var on = !!acct.parcelIds[id];
      btn.textContent = on ? "★ Gemerkt" : "☆ Merken";
      btn.setAttribute("data-on", on ? "1" : "");
    }
    function acctLoadSaved() {
      if (!signedIn()) return Promise.resolve();
      return acctFetch("/map/api/saved").then(function (d) {
        if (!d || !d.ok) return;
        acct.saved = d;
        acct.parcelIds = {};
        d.parcels.forEach(function (p) { acct.parcelIds[p.parcel_id] = true; });
        if (state.selectedId) acctPanelState(state.selectedId);
        acctRenderSaved();
      });
    }
    function acctRenderSaved() {
      var ss = document.getElementById("savedSearches"), sp = document.getElementById("savedParcels");
      ss.innerHTML = acct.saved.searches.length ? "" : '<li class="s-empty">Noch keine. In einer Ergebnisliste „Speichern“ wählen.</li>';
      acct.saved.searches.forEach(function (x) {
        var li = document.createElement("li");
        li.innerHTML = '<a></a><button type="button" aria-label="Entfernen">×</button>';
        li.querySelector("a").innerHTML = esc(x.name || x.summary || "Suche") + "<small>" + x.count + " Flurstücke · " +
          new Date(x.created_at * 1000).toLocaleDateString(LOC) + "</small>";
        li.querySelector("a").addEventListener("click", function () { location.href = "/map?s=" + x.set_id; });
        li.querySelector("button").addEventListener("click", function () {
          acctFetch("/map/api/saved/search?set_id=" + x.set_id, { method: "DELETE" }).then(acctLoadSaved);
        });
        ss.appendChild(li);
      });
      var sf = document.getElementById("savedFilters"), sel = document.getElementById("fSavedSel");
      var filters = acct.saved.filters || [];
      sf.innerHTML = filters.length ? "" : '<li class="s-empty">Noch keine. Im Filter einen Namen eingeben und „Speichern“.</li>';
      sel.innerHTML = '<option value="">' + (filters.length ? "Gespeicherte Filter …" : "Noch keine gespeicherten Filter") + "</option>";
      filters.forEach(function (x) {
        var o = document.createElement("option");
        o.value = x.id; o.textContent = x.name; sel.appendChild(o);
        var li = document.createElement("li");
        li.innerHTML = '<a></a><button type="button" aria-label="Entfernen">×</button>';
        li.querySelector("a").innerHTML = esc(x.name) + "<small>" + new Date(x.created_at * 1000).toLocaleDateString(LOC) + "</small>";
        li.querySelector("a").addEventListener("click", function () { applySnapshot(x.state); });
        li.querySelector("button").addEventListener("click", function () {
          acctFetch("/map/api/saved/filter?id=" + encodeURIComponent(x.id), { method: "DELETE" }).then(acctLoadSaved);
        });
        sf.appendChild(li);
      });
      sp.innerHTML = acct.saved.parcels.length ? "" : '<li class="s-empty">Noch keine. Im Flurstück „Merken“ wählen.</li>';
      acct.saved.parcels.forEach(function (x) {
        var li = document.createElement("li");
        li.innerHTML = '<a></a><button type="button" aria-label="Entfernen">×</button>';
        li.querySelector("a").innerHTML = esc(formatId(x.parcel_id)) + (x.note ? "<small>" + esc(x.note) + "</small>" : "");
        li.querySelector("a").addEventListener("click", function () {
          authHeaders().then(function (h) { return fetch("/map/api/parcel?id=" + encodeURIComponent(x.parcel_id), { headers: h }); })
            .then(function (r) { return r.json(); }).then(function (d) {
            var c = d && d.parcel && d.parcel.centroid;
            if (c) map.flyTo({ center: [c.lng, c.lat], zoom: 17 });
            selectParcel(x.parcel_id);
          });
        });
        li.querySelector("button").addEventListener("click", function () {
          acctFetch("/map/api/saved/parcel?parcel_id=" + encodeURIComponent(x.parcel_id), { method: "DELETE" }).then(acctLoadSaved);
        });
        sp.appendChild(li);
      });
    }
    function acctBilling() {
      return acctFetch("/map/api/me").then(function (me) {
        var box = document.getElementById("billingBox");
        box.hidden = !(me && me.signed_in && me.billing);
        if (box.hidden) return;
        var paid = me.plan === "paid";
        if (paid && gateShown && state.selectedId) selectParcel(state.selectedId, state.building);
        document.getElementById("billingText").textContent = paid ? "Ihr Abo ist aktiv." : "Mehr Textsuchen pro Tag mit dem Abo.";
        var btn = document.getElementById("billingBtn");
        btn.textContent = paid ? "Abo verwalten" : "Abo abschließen";
        btn.onclick = function () {
          if (!paid && STRIPE_PK) { payOpen(); return; }
          btn.disabled = true;
          acctFetch(paid ? "/map/api/billing/portal" : "/map/api/billing/checkout", { method: "POST", body: "{}" })
            .then(function (d) { if (d && d.ok && d.url) location.href = d.url; else toast((d && d.error && d.error.message) || "Nicht möglich.", true); })
            .catch(function () { toast("Gerade nicht erreichbar. Bitte erneut versuchen.", true); })
            .then(function () { btn.disabled = false; });
        };
      });
    }
    function acctRender() {
      var inn = signedIn();
      ["acctIn", "savedIn"].forEach(function (id) { document.getElementById(id).hidden = !inn; });
      ["acctOut", "savedOut"].forEach(function (id) { document.getElementById(id).hidden = inn; });
      document.getElementById("rlSave").hidden = false;
      var userEl = document.getElementById("acctUser");
      if (inn) {
        if (!userEl.childNodes.length) window.Clerk.mountUserButton(userEl);
        var u = window.Clerk.user;
        document.getElementById("acctEmail").textContent = (u && u.primaryEmailAddress && u.primaryEmailAddress.emailAddress) || "";
        acctLoadSaved(); acctBilling();
        if (!document.getElementById("pay").hidden) payMount();
        mergeSeen();
        if (gateShown && state.selectedId) selectParcel(state.selectedId, state.building);
      } else {
        try { window.Clerk.unmountUserButton(userEl); } catch (e) { /* not mounted */ }
        userEl.innerHTML = ""; document.getElementById("acctEmail").textContent = "";
        acct.parcelIds = {}; acct.saved = { searches: [], parcels: [], filters: [] }; acctRenderSaved();
      }
      if (state.selectedId) acctPanelState(state.selectedId);
    }

    // Left rail: search card and layer controls toggle on their own; filter,
    // saved and account share the panel slot next to the search card.
    var PANES = { filter: "filters", saved: "savedPanel", account: "accountPanel", layers: "layersPanel" };
    function railMark() {
      document.querySelectorAll(".rail-btn[data-pane]").forEach(function (b) {
        var p = b.getAttribute("data-pane"), el = null;
        if (p === "search") { b.classList.toggle("on", document.activeElement === document.getElementById("searchInput")); return; }
        else el = document.getElementById(PANES[p]);
        b.classList.toggle("on", !!el && !el.hidden);
      });
    }
    function openPane(name) {
      Object.keys(PANES).forEach(function (k) {
        var el = document.getElementById(PANES[k]);
        var show = k === name ? el.hidden : false;
        if (k === "filter") {
          if (show !== !el.hidden) chipFilter.click();  // the filter panel's own open/close (renders results)
        } else {
          el.hidden = !show;
        }
      });
      if (name === "saved" && !document.getElementById("savedPanel").hidden) acctLoadSaved();
      railMark();
    }
    document.querySelectorAll(".rail-btn[data-pane]").forEach(function (b) {
      b.addEventListener("click", function () {
        var p = b.getAttribute("data-pane");
        if (p === "search") {
          document.getElementById("searchInput").focus();
          railMark();
        } else {
          openPane(p);
        }
      });
    });
    document.getElementById("layersClose").addEventListener("click", function () { document.getElementById("layersPanel").hidden = true; });
    ["savedClose", "accountClose", "filtersClose", "layersClose"].forEach(function (id) {
      document.getElementById(id).addEventListener("click", function () { setTimeout(railMark, 0); });
    });
    chipFilter.addEventListener("click", function () { setTimeout(railMark, 0); });
    railMark();
    window.matchMedia("(max-width: 719px)").addEventListener("change", railMark);

    // Saved filters: the filter panel's state as a small object.
    var F_INPUTS = ["fAreaMin", "fAreaMax", "fSiteMin", "fBrwMin", "fBrwMax", "fValMin", "fValMax", "fSubKm"];
    function onKeys(o) { return Object.keys(o).filter(function (k) { return o[k]; }); }
    function filterSnapshot() {
      var inputs = {};
      F_INPUTS.forEach(function (id) { var v = document.getElementById(id).value.trim(); if (v) inputs[id] = v; });
      return { classes: onKeys(fState.classes), au: onKeys(fState.au), excl: onKeys(fState.excl), bldg: fState.bldg,
               inputs: inputs, sort: fSort.value, kv: document.getElementById("fSubKv").value };
    }
    function applySnapshot(snap) {
      fState = { classes: {}, bldg: snap.bldg || "", excl: {}, au: {} };
      (snap.classes || []).forEach(function (k) { fState.classes[k] = true; });
      (snap.au || []).forEach(function (k) { fState.au[k] = true; });
      (snap.excl || []).forEach(function (k) { fState.excl[k] = true; });
      document.querySelectorAll("#fClasses .chip").forEach(function (b) { b.classList.toggle("active", !!fState.classes[b.getAttribute("data-u")]); });
      document.querySelectorAll("#fActual .chip").forEach(function (b) { b.classList.toggle("active", !!fState.au[b.getAttribute("data-au")]); });
      document.querySelectorAll("#fExcl .chip").forEach(function (b) {
        b.classList.toggle("active", b.getAttribute("data-x").split(",").every(function (x) { return fState.excl[x]; }));
      });
      document.querySelectorAll("#fBldg .chip").forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-b") === fState.bldg); });
      F_INPUTS.forEach(function (id) { document.getElementById(id).value = (snap.inputs && snap.inputs[id]) || ""; });
      if (snap.sort) fSort.value = snap.sort;
      if (snap.kv) document.getElementById("fSubKv").value = snap.kv;
      if (document.getElementById("filters").hidden) openPane("filter");
      applyFilters();
    }
    document.getElementById("fSavedSel").addEventListener("change", function (e) {
      var f = acct.saved.filters.filter(function (x) { return x.id === e.target.value; })[0];
      if (f) applySnapshot(f.state);
    });
    document.getElementById("fSaveBtn").addEventListener("click", function () {
      if (!signedIn()) { needSignIn(); return; }
      var name = document.getElementById("fSaveName").value.trim();
      if (!name) { document.getElementById("fSaveName").focus(); return; }
      acctFetch("/map/api/saved/filter", { method: "POST", body: JSON.stringify({ name: name, state: filterSnapshot() }) })
        .then(function (d) {
          toast(d && d.ok ? "Filter gespeichert." : (d && d.error && d.error.message) || "Speichern nicht möglich.", !(d && d.ok));
          if (d && d.ok) document.getElementById("fSaveName").value = "";
          acctLoadSaved();
        });
    });
    // Clerk (and its cookies) loads only after "Anmelden" or on a device that
    // signed in before (a local flag set at sign-in): visitors stay cookie-free.
    var ACCT_FLAG = "1s_acct", clerkLoading = null;
    function acctFlag(on) {
      try { if (on) localStorage.setItem(ACCT_FLAG, "1"); else localStorage.removeItem(ACCT_FLAG); } catch (e) { /* private mode */ }
    }
    function hadAccount() { try { return localStorage.getItem(ACCT_FLAG) === "1"; } catch (e) { return false; } }
    function loadClerk() {
      if (clerkLoading) return clerkLoading;
      var fapi = "";
      try { fapi = atob(CLERK_PK.split("_")[2]).split("$")[0]; } catch (e) { fapi = ""; }
      if (!/^[a-z0-9.-]+$/i.test(fapi)) return Promise.reject(new Error("bad key"));
      var loadClerkScript = function (src) {
        return new Promise(function (res, rej) {
          var sc = document.createElement("script");
          sc.src = src; sc.async = true; sc.crossOrigin = "anonymous";
          sc.setAttribute("data-clerk-publishable-key", CLERK_PK);
          sc.onload = res; sc.onerror = rej;
          document.head.appendChild(sc);
        });
      };
      clerkLoading = loadClerkScript("https://" + fapi + "/npm/@clerk/ui@1/dist/ui.browser.js")
        .then(function () { return loadClerkScript("https://" + fapi + "/npm/@clerk/clerk-js@6/dist/clerk.browser.js"); })
        // German texts for the sign-in dialog (Clerk's own translation, served by us).
        .then(function () {
          if (LANG !== "de" || window.__clerkDE) return;
          return new Promise(function (res) {
            var sc = document.createElement("script");
            sc.src = "/map/clerk-de.js"; sc.onload = res; sc.onerror = res;  // English if it fails
            document.head.appendChild(sc);
          });
        })
        .then(function () { return window.Clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor },
          localization: LANG === "de" && window.__clerkDE ? window.__clerkDE : undefined,
          // Without these Clerk sends people to the site root (the landing page).
          signInFallbackRedirectUrl: "/map", signUpFallbackRedirectUrl: "/map", afterSignOutUrl: "/map" }); })
        .then(function () {
          acctRender();
          window.Clerk.addListener(function () { acctFlag(signedIn()); acctRender(); });
        });
      clerkLoading.catch(function (e) { console.warn("accounts unavailable", e); clerkLoading = null; });
      return clerkLoading;
    }
    function needSignIn() {
      // Back to this exact map view after sign-in (Google and e-mail links
      // leave the page); reopen the payment popup if it started there. The
      // flag makes the returning page load Clerk and pick up the session.
      var back = new URL(location.href);
      back.searchParams.delete("__clerk_db_jwt");
      if (!document.getElementById("pay").hidden) back.searchParams.set("pay", "1"); else back.searchParams.delete("pay");
      var to = back.pathname + back.search + back.hash;
      acctFlag(true);
      loadClerk().then(function () {
        if (!signedIn()) window.Clerk.openSignIn({ forceRedirectUrl: to, signUpForceRedirectUrl: to });
      })
        .catch(function () { toast("Anmeldung gerade nicht möglich.", true); });
    }
    // Payment popup: "Early Access anfordern" opens Stripe's embedded Checkout
    // for the one plan. Stripe.js loads only here (not for map visitors); the
    // subscription belongs to the account, so signing in comes first.
    var STRIPE_PK = "${spk}", stripeLoading = null, payCheckout = null, payPlanShown = false, payInterval = "year", payGen = 0;
    var payEl = document.getElementById("pay"), payStep = document.getElementById("payStep");
    var payBox = document.getElementById("payCheckout");
    function loadStripe() {
      if (stripeLoading) return stripeLoading;
      stripeLoading = new Promise(function (res, rej) {
        var sc = document.createElement("script");
        sc.src = "https://js.stripe.com/endive/stripe.js"; sc.async = true;
        sc.onload = function () { res(window.Stripe(STRIPE_PK)); }; sc.onerror = rej;
        document.head.appendChild(sc);
      });
      stripeLoading.catch(function () { stripeLoading = null; });
      return stripeLoading;
    }
    function payMsg(html) { payStep.innerHTML = html; payStep.hidden = !html; }
    function payMoney(cents, cur) {
      return new Intl.NumberFormat(LOC, { style: "currency", currency: cur.toUpperCase(),
        minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);
    }
    // Billing choice: yearly and monthly (from Stripe), yearly preselected.
    function payPlan() {
      if (payPlanShown) return;
      fetch("/map/api/billing/plan").then(function (r) { return r.json(); }).then(function (d) {
        var p = d && d.ok && d.plan;
        if (!p || !p.options || !p.options.length) return;
        payPlanShown = true;
        document.getElementById("payTitle").textContent = p.name;
        var by = {};
        p.options.forEach(function (o) { if (o.amount !== null && o.interval_count === 1) by[o.interval] = o; });
        var y = by.year, m = by.month;
        var vat = function (o) { return o.tax_behavior === "exclusive" ? " zzgl. USt." : ""; };
        var opts = document.getElementById("payOpts"), price = document.getElementById("payPrice");
        if (!y || !m) {  // one option only: plain price line
          var o = y || m || p.options[0];
          if (o && o.amount !== null) price.innerHTML = "<b>" + esc(payMoney(o.amount, o.currency)) + "</b> pro " + (o.interval === "year" ? "Jahr" : "Monat") + vat(o);
          payInterval = o && o.interval === "year" ? "year" : "month";
          return;
        }
        var save = m.amount * 12 - y.amount;
        opts.innerHTML =
          '<button type="button" class="pay-opt" role="radio" data-int="year">' +
            '<span class="pay-tag">Jährlich' + (save > 0 ? " · spart " + esc(payMoney(save, y.currency)) : "") + "</span>" +
            "<b>" + esc(payMoney(y.amount, y.currency)) + "</b>" +
            '<span class="pay-sub">pro Jahr' + vat(y) + ' · ca. ' + esc(payMoney(Math.round(y.amount / 1200) * 100, y.currency)) + " pro Monat</span></button>" +
          '<button type="button" class="pay-opt" role="radio" data-int="month">' +
            '<span class="pay-tag">Monatlich</span>' +
            "<b>" + esc(payMoney(m.amount, m.currency)) + "</b>" +
            '<span class="pay-sub">pro Monat' + vat(m) + ' · ' + esc(payMoney(m.amount * 12, m.currency)) + " im Jahr</span></button>";
        opts.hidden = false;
        price.innerHTML = "";
        var mark = function () {
          opts.querySelectorAll(".pay-opt").forEach(function (b) {
            var on = b.getAttribute("data-int") === payInterval;
            b.classList.toggle("on", on); b.setAttribute("aria-checked", on ? "true" : "false");
          });
        };
        mark();
        opts.querySelectorAll(".pay-opt").forEach(function (b) {
          b.addEventListener("click", function () {
            var v = b.getAttribute("data-int");
            if (v === payInterval) return;
            payInterval = v; mark();
            if (payCheckout || payBox.classList.contains("loading")) { payUnmount(); payMount(); }
          });
        });
      }).catch(function () { /* options stay hidden; Checkout shows the price */ });
    }
    function payUnmount() {
      payGen++;  // a form still loading for the old choice is dropped
      if (payCheckout) { try { payCheckout.destroy(); } catch (e) { /* already gone */ } }
      payCheckout = null; payBox.innerHTML = ""; payBox.classList.remove("loading");
    }
    function payMount() {
      if (payCheckout || payBox.classList.contains("loading")) return;
      if (!signedIn()) {
        payMsg('Das Abo gehört zu Ihrem 1Sense-Konto. Bitte melden Sie sich an oder legen Sie ein Konto an – danach geht es hier mit der Zahlung weiter.' +
          '<br><button class="acct-btn primary" id="paySignIn" type="button">Anmelden und weiter</button>');
        document.getElementById("paySignIn").addEventListener("click", needSignIn);
        return;
      }
      payMsg("");
      payBox.classList.add("loading");
      var gen = ++payGen;
      var fetchClientSecret = function () {
        return acctFetch("/map/api/billing/checkout", { method: "POST", body: JSON.stringify({ embedded: true, interval: payInterval, lang: LANG }) })
          .then(function (d) {
            if (d && d.ok && d.client_secret) return d.client_secret;
            var err = new Error((d && d.error && d.error.message) || "Bezahlung gerade nicht möglich.");
            err.code = d && d.error && d.error.code;
            throw err;
          });
      };
      // Ask our API first so "already subscribed" or sign-in problems show as a
      // message instead of an empty Stripe frame.
      var secretP = fetchClientSecret();
      Promise.all([loadStripe(), secretP]).then(function (r) {
        return r[0].createEmbeddedCheckoutPage({
          fetchClientSecret: function () { return secretP; },
          onComplete: function () {
            payUnmount();
            payDone(payInterval);
            setTimeout(acctBilling, 2500);
          }
        });
      }).then(function (co) {
        if (gen !== payGen || payEl.hidden) { try { co.destroy(); } catch (e) { /* closed or switched meanwhile */ } return; }
        payCheckout = co;
        payBox.classList.remove("loading");
        co.mount("#payCheckout");
      }).catch(function (e) {
        if (gen !== payGen) return;
        payBox.classList.remove("loading");
        if (e && e.code === "already_subscribed") {
          payMsg('Ihr Abo ist bereits aktiv.<br><button class="acct-btn primary" id="payPortal" type="button">Abo verwalten</button>');
          document.getElementById("payPortal").addEventListener("click", function () {
            acctFetch("/map/api/billing/portal", { method: "POST", body: "{}" })
              .then(function (d) { if (d && d.ok && d.url) location.href = d.url; else toast((d && d.error && d.error.message) || "Nicht möglich.", true); });
          });
        } else {
          payMsg(esc((e && e.message) || "Bezahlung gerade nicht möglich.") +
            ' <a href="https://1sensedata.com/access">Early Access per Formular anfragen</a>.');
        }
      });
    }
    function payOpen() {
      payEl.hidden = false;
      payPlan();
      if (signedIn()) { payMount(); return; }
      loadClerk().then(payMount).catch(function () { payMsg("Anmeldung gerade nicht möglich."); });
    }
    // After payment the popup shows only a confirmation (also when Stripe
    // sent the buyer to their bank and back: ?billing=ok).
    function payDone(interval) {
      var what = interval === "year" ? "jährliche" : interval === "month" ? "monatliche" : "";
      document.getElementById("payDoneWhat").textContent = "Ihr " + (what ? what + "s " : "") + "Abo „" +
        document.getElementById("payTitle").textContent + "“ ist abgeschlossen.";
      var u = signedIn() && window.Clerk.user, mail = u && u.primaryEmailAddress && u.primaryEmailAddress.emailAddress;
      document.getElementById("payDoneMail").textContent = mail ? " an " + mail : "";
      payMsg("");
      payEl.querySelector(".pay-card").classList.add("done");
      payEl.hidden = false;
    }
    function payClose() {
      payEl.hidden = true; payUnmount(); payMsg("");
      payEl.querySelector(".pay-card").classList.remove("done");
    }
    document.getElementById("payDoneBtn").addEventListener("click", function () { payClose(); });
    if (CLERK_PK && STRIPE_PK && new URL(location.href).searchParams.get("pay") === "1") {
      var noPay = new URL(location.href);
      noPay.searchParams.delete("pay");
      history.replaceState(null, "", noPay.pathname + noPay.search + noPay.hash);
      setTimeout(payOpen, 0);
    }
    if (CLERK_PK && STRIPE_PK) {
      document.querySelectorAll("[data-pay]").forEach(function (a) {
        a.addEventListener("click", function (e) { e.preventDefault(); payOpen(); });
      });
      document.getElementById("payClose").addEventListener("click", payClose);
      payEl.addEventListener("click", function (e) { if (e.target === payEl) payClose(); });
      document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !payEl.hidden) payClose(); });
    }
    if (CLERK_PK) {
      // Signed-out state without loading anything: the buttons ask for sign-in.
      document.getElementById("rlSave").hidden = false;
      if (hadAccount()) loadClerk();
      ["acctSignIn", "savedSignIn"].forEach(function (id) { document.getElementById(id).addEventListener("click", needSignIn); });
      document.getElementById("acctProfile").addEventListener("click", function () { window.Clerk.openUserProfile(); });
      document.getElementById("acctSignOut").addEventListener("click", function () { acctFlag(false); window.Clerk.signOut(); });
      var billingQ = new URL(location.href).searchParams.get("billing");
      if (billingQ === "ok") {
        var noQ = new URL(location.href);
        noQ.searchParams.delete("billing");
        history.replaceState(null, "", noQ.pathname + noQ.search + noQ.hash);
        if (STRIPE_PK) { payPlan(); payDone(""); loadClerk().then(function () { payDone(""); }).catch(function () {}); }
        else toast("Danke! Das Abo ist aktiv, sobald Stripe die Zahlung bestätigt hat. Die Eigentümerdaten schalten wir von Hand frei und melden uns per E-Mail.");
      }
      if (billingQ === "cancel") toast("Bezahlung abgebrochen – es wurde nichts berechnet.");
      document.getElementById("savedClose").addEventListener("click", function () { document.getElementById("savedPanel").hidden = true; });
      document.getElementById("accountClose").addEventListener("click", function () { document.getElementById("accountPanel").hidden = true; });
      document.getElementById("panelSave").addEventListener("click", function () {
        if (!signedIn()) { needSignIn(); return; }
        var id = state.selectedId, on = !!acct.parcelIds[id];
        (on ? acctFetch("/map/api/saved/parcel?parcel_id=" + encodeURIComponent(id), { method: "DELETE" })
            : acctFetch("/map/api/saved/parcel", { method: "POST", body: JSON.stringify({ parcel_id: id }) }))
          .then(function (d) { if (d && d.ok === false) toast(d.error.message, true); return acctLoadSaved(); });
      });
      document.getElementById("rlSave").addEventListener("click", function () {
        if (!signedIn()) { needSignIn(); return; }
        var sid = (rs.set && rs.set.id) || new URL(location.href).searchParams.get("s");
        if (!sid) return;
        acctFetch("/map/api/saved/search", { method: "POST", body: JSON.stringify({ set_id: sid, name: rs.set && rs.set.summary }) })
          .then(function (d) { toast(d && d.ok ? "Suche gespeichert." : (d && d.error && d.error.message) || "Speichern nicht möglich.", !(d && d.ok)); acctLoadSaved(); });
      });
      document.getElementById("acctDelete").addEventListener("click", function () {
        if (!confirm(t("Konto, gespeicherte Suchen, Filter und gemerkte Flurstücke endgültig löschen? Das lässt sich nicht rückgängig machen."))) return;
        acctFetch("/map/api/me", { method: "DELETE" }).then(function (d) {
          if (d && d.ok) { toast("Konto gelöscht."); acctFlag(false); window.Clerk.signOut(); }
          else toast((d && d.error && d.error.message) || "Löschen nicht möglich.", true);
        });
      });
    }

    function closePanel() {
      dropInlinePano();
      panel.hidden = true;
      state.selectedId = null;
      state.building = null;
      setBuildingHighlight("bldg-sel", null);
      if (map.getLayer("parcel-selected")) {
        map.setFilter("parcel-selected", ["==", ["get", "id"], ""]);
      }
      if (map.getLayer("parcel-site")) map.setFilter("parcel-site", ["==", ["get", "site"], "-"]);
    }
  }
})();
</script>
</body>
</html>`;
}
