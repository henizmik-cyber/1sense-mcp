/** /map/quellen — the full source and license list behind the map.
 * Several Länder license under CC BY 4.0 or dl-de/by-2.0, which require a
 * visible attribution; the map's attribution control links here. Keep this
 * list in step with the Länder actually loaded (see src/lib/coverage.ts). */

import { LAND_NAMES } from "./lib/coverage.js";

interface Source {
  land: string;
  data: string;
  credit: string;
  license: string;
  licenseUrl: string;
}

const DL_ZERO = "https://www.govdata.de/dl-de/zero-2-0";
const DL_BY = "https://www.govdata.de/dl-de/by-2-0";
const CC_BY = "https://creativecommons.org/licenses/by/4.0/";

const SOURCES: Source[] = [
  { land: "Nordrhein-Westfalen", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude, Tatsächliche Nutzung (ALKIS)", credit: "© Geobasis NRW", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { land: "Schleswig-Holstein", data: "Flurstücke, Luftbilder, 3D-Gebäude, Tatsächliche Nutzung (ALKIS)", credit: "© GeoBasis-DE/LVermGeo SH", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Hamburg", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude, Tatsächliche Nutzung (ALKIS)", credit: "Freie und Hansestadt Hamburg, Landesbetrieb Geoinformation und Vermessung (LGV)", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Niedersachsen", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude, Tatsächliche Nutzung (ALKIS)", credit: "© GeoBasis-DE/LGLN 2026", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Bremen", data: "Flurstücke, Bodenrichtwerte (über BORIS.NI), Luftbilder, 3D-Gebäude, Tatsächliche Nutzung (ALKIS)", credit: "Landesamt GeoInformation Bremen", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Hessen", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude, Tatsächliche Nutzung (ALKIS)", credit: "Hessische Verwaltung für Bodenmanagement und Geoinformation (HVBG), Daten verändert", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { land: "Rheinland-Pfalz", data: "Flurstücke, Luftbilder, 3D-Gebäude, Bodenrichtwerte 2026 (aus dem offenen BORIS-Kartendienst übernommen), Tatsächliche Nutzung (ALKIS)", credit: "©GeoBasis-DE / LVermGeoRP (2026), dl-de/by-2-0, www.lvermgeo.rlp.de [Daten bearbeitet]", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Baden-Württemberg", data: "Flurstücke, Luftbilder, 3D-Gebäude, Tatsächliche Nutzung (ALKIS)", credit: "Datenquelle: LGL, www.lgl-bw.de", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Saarland", data: "Flurstücke, Luftbilder, 3D-Gebäude (aus dem INSPIRE-Dienst Gebäude 3D, in Kacheln umgerechnet), Tatsächliche Nutzung (ALKIS)", credit: "© GeoBasis DE/LVGL-SL 2026", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Berlin", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude, Tatsächliche Nutzung (ALKIS)", credit: "Geoportal Berlin", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { land: "Brandenburg", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude, Tatsächliche Nutzung (ALKIS)", credit: "© GeoBasis-DE/LGB", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Mecklenburg-Vorpommern", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude, Tatsächliche Nutzung (ALKIS)", credit: "© GeoBasis-DE/M-V 2026", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Sachsen", data: "Flurstücke, Luftbilder, 3D-Gebäude, Bodenrichtwerte (nur Kartenbild), Tatsächliche Nutzung (ALKIS)", credit: "Quelle: GeoSN", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Sachsen-Anhalt", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude, Tatsächliche Nutzung (ALKIS)", credit: "© GeoBasis-DE / LVermGeo ST", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Thüringen", data: "Flurstücke, Bodenrichtwerte, Luftbilder, Tatsächliche Nutzung (ALKIS)", credit: "© GDI-Th", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Niedersachsen / Bremen (BORIS.NI)", data: "Bodenrichtwerte", credit: "© GDI-NI", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Mecklenburg-Vorpommern (BORIS.MV)", data: "Bodenrichtwerte", credit: "Gutachterausschüsse für Grundstückswerte in Mecklenburg-Vorpommern", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Leipzig", data: "Bodenrichtwerte 2026", credit: "Stadt Leipzig", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Chemnitz", data: "Bodenrichtwerte 2026", credit: "Stadt Chemnitz, 2026", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Dresden", data: "Bodenrichtwerte (Stichtag 2024, neuester veröffentlichter)", credit: "Landeshauptstadt Dresden", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Bayern", data: "Luftbilder, 3D-Gebäude (LoD2, in Kacheln umgerechnet), Tatsächliche Nutzung (ALKIS, Nutzungsflächen in Gruppen eingefärbt, Eigennamen weggelassen), ALKIS-Parzellarkarte als Kartenbild (keine Flurstücksnummern, zur Maßentnahme nur bedingt geeignet). Flurstücksdaten selbst sind in Bayern nicht offen.", credit: "Bayerische Vermessungsverwaltung – www.geodaten.bayern.de [Daten bearbeitet]; Europäische Union, enthält Copernicus Sentinel-2 Daten, verarbeitet durch das BKG", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Europa (Copernicus)", data: "Satellitenbild für kleine Maßstäbe (Sentinel-2, 10 m)", credit: "Europäische Union, enthält veränderte Copernicus-Sentinel-Daten, bereitgestellt durch das BKG", license: "Copernicus-Datennutzung (frei)", licenseUrl: "https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice" },
  { land: "Bund (BKG)", data: "Gemeinde- und Kreisnamen und -umrisse (Verwaltungsgebiete VG250) für Suche und Standortangaben, Umriss Bayern", credit: "© GeoBasis-DE / BKG 2026", license: "dl-de/by-2.0", licenseUrl: DL_BY },
];

/** Required credits for the Länder whose parcels a result shows (by
 * Flurstückskennzeichen prefix), e.g. for the in-chat map's footer. */
export function creditsForLandPrefixes(prefixes: Iterable<string>): { land: string; credit: string; license: string; license_url: string }[] {
  const names = new Set([...prefixes].map((p) => LAND_NAMES[p]).filter(Boolean));
  return SOURCES.filter((s) => names.has(s.land))
    .map((s) => ({ land: s.land, credit: s.credit, license: s.license, license_url: s.licenseUrl }));
}

/** Attribution line per Land prefix, for pages that show parcels (print view). */
export function creditTextByPrefix(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const prefix of Object.keys(LAND_NAMES)) {
    const c = creditsForLandPrefixes([prefix])[0];
    if (c) out[prefix] = `${c.land}: ${c.credit} (${c.license})`;
  }
  return out;
}

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function sourcesPage(): string {
  const rows = SOURCES.map(
    (s) => `<tr><td>${esc(s.land)}</td><td>${esc(s.data)}</td><td>${esc(s.credit)}</td>` +
      `<td><a href="${s.licenseUrl}">${esc(s.license)}</a></td></tr>`,
  ).join("\n");
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>1Sense — Quellen</title>
<link rel="stylesheet" href="https://fonts.bunny.net/css?family=petrona:400,600|instrument-sans:400,500&display=swap">
<style>
:root { --ink: #1f2322; --sand-100: #f4efec; --rule: rgba(31,35,34,0.15); }
body { margin: 0; background: #fff; color: var(--ink); font-family: "Instrument Sans", system-ui, sans-serif; font-size: 15px; line-height: 1.5; }
main { max-width: 920px; margin: 0 auto; padding: 40px 16px 72px; }
.top a { color: inherit; text-decoration: none; border-bottom: 1px solid var(--rule); }
h1 { font-family: "Petrona", Georgia, serif; font-weight: 600; font-size: 32px; margin: 32px 0 12px; }
p { color: rgba(31,35,34,0.8); }
.table-wrap { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; margin-top: 20px; font-size: 14px; }
th, td { text-align: left; padding: 9px 10px; border-top: 1px solid var(--rule); vertical-align: top; }
th { font-weight: 500; background: var(--sand-100); }
td a { color: inherit; }
</style>
</head>
<body>
<main>
  <nav class="top"><a href="/map">← Zur Karte</a></nav>
  <h1>Quellen &amp; Lizenzen</h1>
  <p>Die Karte zeigt amtliche offene Geodaten der Länder. Eigentümerdaten sind nicht Teil dieser Daten und werden auf der Karte nicht angezeigt.
  Bayern stellt Flurstücke nicht als offene Daten bereit. Bodenrichtwerte sind nur für Länder enthalten, die sie offen veröffentlichen.</p>
  <div class="table-wrap">
  <table>
    <thead><tr><th>Land</th><th>Daten</th><th>Quellenvermerk</th><th>Lizenz</th></tr></thead>
    <tbody>
${rows}
    </tbody>
  </table>
  </div>
  <p style="margin-top:24px">Grundkarte: OpenFreeMap, © OpenMapTiles, Daten © OpenStreetMap-Mitwirkende.</p>
  <p>Adresssuche: <a href="https://photon.komoot.io/">Photon</a> (komoot), Daten © OpenStreetMap-Mitwirkende (ODbL). Eingegebene Adressen gehen direkt vom Browser an Photon; Flurstücks-, Gemeinde- und Gemarkungssuche laufen über 1Sense. In Suchergebnislisten fragt der Browser Photon außerdem nach der nächstgelegenen Adresse der angezeigten Flurstücke (nur Straße, Hausnummer, PLZ; Flurstücke selbst haben keine Adresse).</p>
  <p>Standortebenen: Stromnetz (Leitungen ab 60 kV, Umspannwerke) © OpenStreetMap-Mitwirkende (<a href="https://opendatacommons.org/licenses/odbl/">ODbL</a>), als eigene Ebene getrennt von den Katasterdaten.
  Erzeugungseinheiten ab 1 MW: Datenquelle: Marktstammdatenregister, © Bundesnetzagentur (<a href="${DL_BY}">dl-de/by-2.0</a>); Einheiten ohne Koordinaten im Register sind beim zugehörigen Kraftwerk aus OpenStreetMap oder ungefähr in der Mitte ihrer Gemeinde bzw. ihres Kreises (VG250) eingezeichnet.
  Schutzgebiete © BfN 2026; Wasserschutz- und Überschwemmungsgebiete © WasserBLIcK/BfG und Länder (<a href="${CC_BY}">CC BY 4.0</a>).
  Freie Netzanschlusskapazität ist nicht öffentlich und nicht Teil dieser Daten.</p>
  <p>Straßenansicht im Flurstücksfenster: <a href="https://panoramax.fr/">Panoramax</a> (offene, föderierte Straßenbilder; Gesichter und Kennzeichen macht der jeweilige Betreiber unkenntlich). Lizenz je Bild, meist <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.de">CC BY-SA 4.0</a>; Urheber und Lizenz stehen auf der verlinkten Bildseite. Das nächstgelegene Bild sucht 1Sense; das Bild selbst lädt Ihr Browser direkt vom Panoramax-Server. Wo im Umkreis von 80 m kein offenes Bild existiert, zeigt die Karte keines.</p>
  <p>Tatsächliche Nutzung und zusammenhängende Flächen: aus den Nutzungsflächen des Liegenschaftskatasters (ALKIS) der Länder abgeleitet [Daten bearbeitet] – je Flurstück die überwiegende Nutzung nach Fläche, ein zweiter Anteil ab 20 % und die Parkplatzfläche. „Zusammenhängend“ fasst angrenzende Flurstücke derselben Nutzungsgruppe zusammen; angrenzend heißt nicht derselbe Eigentümer. Das ist die heutige Nutzung laut Kataster, kein Planungsrecht. Quellenvermerke wie oben je Land.</p>
  <p>Postleitzahlgebiete (Suche und Umkreissuche): © OpenStreetMap-Mitwirkende (ODbL), Postfach- und Großkunden-PLZ als Punkt aus <a href="https://www.geonames.org/">GeoNames</a> (CC BY 4.0); Ortsnamen aus VG250 (© GeoBasis-DE / BKG, dl-de/by-2.0).</p>
</main>
</body>
</html>`;
}
