/** /map/quellen — the full source and license list behind the map.
 * Several Länder license under CC BY 4.0 or dl-de/by-2.0, which require a
 * visible attribution; the map's attribution control links here. Keep this
 * list in step with the Länder actually loaded (see src/lib/coverage.ts). */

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
  { land: "Nordrhein-Westfalen", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude", credit: "© Geobasis NRW", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { land: "Schleswig-Holstein", data: "Flurstücke, Luftbilder, 3D-Gebäude", credit: "© GeoBasis-DE/LVermGeo SH", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Hamburg", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude", credit: "Freie und Hansestadt Hamburg, Landesbetrieb Geoinformation und Vermessung (LGV)", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Niedersachsen", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude", credit: "© GeoBasis-DE/LGLN 2026", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Bremen", data: "Flurstücke, Bodenrichtwerte (über BORIS.NI), Luftbilder, 3D-Gebäude", credit: "Landesamt GeoInformation Bremen", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Hessen", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude", credit: "Hessische Verwaltung für Bodenmanagement und Geoinformation (HVBG), Daten verändert", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { land: "Rheinland-Pfalz", data: "Flurstücke, Luftbilder, 3D-Gebäude, Bodenrichtwerte (nur Kartenbild)", credit: "©GeoBasis-DE / LVermGeoRP 2026", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Baden-Württemberg", data: "Flurstücke, Luftbilder, 3D-Gebäude", credit: "Datenquelle: LGL, www.lgl-bw.de", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Saarland", data: "Flurstücke, Luftbilder", credit: "© GeoBasis DE/LVGL-SL 2026", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Berlin", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude", credit: "Geoportal Berlin", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { land: "Brandenburg", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude", credit: "© GeoBasis-DE/LGB", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Mecklenburg-Vorpommern", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude", credit: "© GeoBasis-DE/M-V 2026", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Sachsen", data: "Flurstücke, Luftbilder, 3D-Gebäude, Bodenrichtwerte (nur Kartenbild)", credit: "Quelle: GeoSN", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Sachsen-Anhalt", data: "Flurstücke, Bodenrichtwerte, Luftbilder, 3D-Gebäude", credit: "© GeoBasis-DE / LVermGeo ST", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Thüringen", data: "Flurstücke, Bodenrichtwerte, Luftbilder", credit: "© GDI-Th", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Niedersachsen / Bremen (BORIS.NI)", data: "Bodenrichtwerte", credit: "© GDI-NI", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Mecklenburg-Vorpommern (BORIS.MV)", data: "Bodenrichtwerte", credit: "Gutachterausschüsse für Grundstückswerte in Mecklenburg-Vorpommern", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Leipzig", data: "Bodenrichtwerte 2026", credit: "Stadt Leipzig", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Chemnitz", data: "Bodenrichtwerte 2026", credit: "Stadt Chemnitz, 2026", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Dresden", data: "Bodenrichtwerte (Stichtag 2024, neuester veröffentlichter)", credit: "Landeshauptstadt Dresden", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Trier", data: "Bodenrichtwerte 2026", credit: "(c) Stadt Trier (2026) / dl-de/by2-0, www.trier.de", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Bayern", data: "Luftbilder, 3D-Gebäude, Flurkarte als Kartenbild (keine Flurstücksdaten)", credit: "© Bayerische Vermessungsverwaltung; Europäische Union, enthält Copernicus Sentinel-2 Daten, verarbeitet durch das BKG", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Europa (Copernicus)", data: "Satellitenbild für kleine Maßstäbe (Sentinel-2, 10 m)", credit: "Europäische Union, enthält veränderte Copernicus-Sentinel-Daten, bereitgestellt durch das BKG", license: "Copernicus-Datennutzung (frei)", licenseUrl: "https://sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice" },
  { land: "Bund (BKG)", data: "Gemeinde- und Kreisnamen (Verwaltungsgebiete VG250), Umriss Bayern", credit: "© GeoBasis-DE / BKG 2026", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  // Bauleitpläne (Zoning-Layer; vollständiges Verzeichnis: docs/zoning-inventory.md)
  { land: "Hamburg", data: "Bauleitpläne (XPlanung; Festsetzungen für ca. 70 % der Pläne)",credit: "Freie und Hansestadt Hamburg, Behörde für Stadtentwicklung und Wohnen", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Schleswig-Holstein", data: "Bauleitpläne (XPlanung, Festsetzungen; nur an die Landesplattform gelieferte Pläne)", credit: "© GDI-SH / Gemeinden", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Bremen", data: "Bauleitpläne (XPlanung; überwiegend Umringe)", credit: "Stadtgemeinde Bremen, Die Senatorin für Bau, Mobilität und Stadtentwicklung", license: "CC-BY", licenseUrl: CC_BY },
  { land: "Sachsen-Anhalt", data: "Bauleitpläne (XPlanung, Festsetzungen)", credit: "GDI-LSA", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { land: "Nordrhein-Westfalen", data: "Bauleitpläne (Umringe + Plandokument-Links)", credit: "© Land NRW", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Rheinland-Pfalz", data: "Bebauungsplan-Umringe + Scan-Links", credit: "Zentrale Stelle GDI-RP", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Baden-Württemberg", data: "Bebauungsplan-Umringe (Teilabdeckung)", credit: "© Daten aus dem Geoportal Raumordnung Baden-Württemberg", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Berlin", data: "Bebauungsplanverfahren (Umringe + Scan-PDF)", credit: "Geoportal Berlin", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { land: "Brandenburg", data: "Rechtswirksame Bebauungspläne (Umringe)", credit: "Gemeinsame Landesplanungsabteilung Berlin-Brandenburg", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Mecklenburg-Vorpommern", data: "Bauleitpläne (Umringe + Bauportal-Link)", credit: "Ministerium für Inneres und Bau M-V", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Sachsen", data: "Bebauungsplan-Umringe", credit: "RAPIS Sachsen, Landesdirektion Sachsen", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Thüringen", data: "Bauleitpläne (Umringe + Plandokumente)", credit: "© GDI-Th", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Hessen (Kommunen und Kreise)", data: "Bebauungspläne Frankfurt, Wiesbaden, Kassel, Darmstadt, Gießen, Hanau, Fulda, Rodgau u. a.; Kreisdienste Kassel, Fulda, Wetterau, GDI-Südhessen, Nordhessen, Vogelsberg, Marburg-Biedenkopf; Regionalverband FrankfurtRheinMain (Umringe, meist mit Plan-PDF)", credit: "Die jeweiligen Städte, Gemeinden und Landkreise in Hessen", license: "überwiegend dl-de/by-2.0; teils nur nicht-kommerziell", licenseUrl: "https://www.govdata.de/dl-de/by-2-0" },
  { land: "Bayern (RIWA)", data: "Bebauungspläne der Landkreise und Gemeinden mit RIWA-GIS/vianovis (Umringe, Namen, Plan-PDF)", credit: "Die jeweiligen Landratsämter und Gemeinden; RIWA GmbH", license: "Nutzungsbedingungen der Landkreise und Gemeinden", licenseUrl: "https://www.riwagis.de/" },
  { land: "Niedersachsen, Hessen, Saarland, Bayern", data: "Bebauungsplan-Umringe (Zusammenstellung kommunaler Quellen)", credit: "Geltungsbereiche der Bauleitpläne in Deutschland © Minonexus GmbH (Zusammenstellung)", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Niedersachsen (Hannover)", data: "Rechtsverbindliche Bebauungspläne (Umringe + Plan-PDF)", credit: "Landeshauptstadt Hannover, Hannover-GIS", license: "Nutzungsbedingungen der Stadt Hannover", licenseUrl: "https://www.hannover-gis.de/GIS/?thema=3" },
  { land: "Niedersachsen (Langenhagen)", data: "Bebauungspläne (INSPIRE Geplante Bodennutzung, Plan-PDF)", credit: "Stadt Langenhagen", license: "CC BY 4.0", licenseUrl: CC_BY },
  { land: "Niedersachsen (Garbsen, Lehrte)", data: "Bebauungsplan-Umringe mit Namen (Garbsen mit Urkunde-PDF)", credit: "Stadt Garbsen; Stadt Lehrte", license: "Nutzungsbedingungen der Städte", licenseUrl: "https://www.garbsen.de/" },
  { land: "Niedersachsen (Pattensen, Hemmingen)", data: "Bebauungspläne (XPlanung, Plan-PDF)", credit: "Stadt Pattensen; Stadt Hemmingen", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { land: "Niedersachsen (Neustadt a. Rbge.)", data: "Bebauungsplan-Umringe mit Namen", credit: "Stadt Neustadt a. Rbge., Geoportal hannIT", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.neustadt-a-rbge.de/" },
  { land: "Niedersachsen (Hildesheim)", data: "Bebauungspläne (INSPIRE Geplante Bodennutzung, Plan-PDF)", credit: "Stadt Hildesheim", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Niedersachsen (Osnabrück)", data: "Bebauungspläne (Umringe + Plan-PDF)", credit: "Stadt Osnabrück, Fachdienst Geodaten", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Niedersachsen (Göttingen)", data: "Bebauungspläne (INSPIRE Geplante Bodennutzung, Plan-PDF)", credit: "Stadt Göttingen", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Niedersachsen (Wolfsburg)", data: "Bebauungsplanübersicht (Umringe + Plan-PDF)", credit: "Stadt Wolfsburg", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Niedersachsen (Oldenburg)", data: "Bebauungsplanauskunft (Umringe + Plan-PDF)", credit: "Stadt Oldenburg (Oldb)", license: "dl-de/zero-2.0 (Open-Data-Fassung)", licenseUrl: DL_ZERO },
  { land: "Niedersachsen (Celle)", data: "Bebauungspläne (Umringe + Plan-PDF)", credit: "Stadt Celle", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { land: "Niedersachsen (Salzgitter)", data: "Bebauungspläne (Umringe + Plan-PDF)", credit: "Stadt Salzgitter", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.salzgitter.de/" },
  { land: "Niedersachsen (Goslar)", data: "Rechtskräftige Bebauungspläne (Umringe + Plan-PDF)", credit: "Stadt Goslar, Bauservice/Geodaten", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.goslar.de/" },
  { land: "Niedersachsen (Wolfenbüttel)", data: "Planauskunft (Umringe, Plan-PDF über den Landkreis)", credit: "Stadt Wolfenbüttel; Landkreis Wolfenbüttel, Abteilung Planung", license: "Nutzungsbedingungen von Stadt und Landkreis", licenseUrl: "https://www.wolfenbuettel.de/" },
  { land: "Niedersachsen (Hameln)", data: "Bebauungspläne und Änderungen (Umringe mit Namen)", credit: "Stadt Hameln, BürgerGIS", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.hameln.de/" },
  { land: "Niedersachsen (Cuxhaven)", data: "Bebauungspläne und Satzungen (Umringe + Plan-PDF)", credit: "Stadt Cuxhaven, GIS", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.cuxhaven.de/" },
  { land: "Niedersachsen (Stade)", data: "Bebauungspläne Hansestadt Stade (Umringe + Plan-PDF, NOLIS-Navigator)", credit: "Hansestadt Stade; Landkreis Stade", license: "Nutzungsbedingungen von Stadt und Landkreis", licenseUrl: "https://www.stadt-stade.info/" },
  { land: "Niedersachsen (Landkreis Stade)", data: "Bebauungspläne und Satzungen der kreisangehörigen Gemeinden (Umringe + Plan-PDF)", credit: "Landkreis Stade, Bebauungsplan-Bürgerportal", license: "Nutzungsbedingungen des Landkreises", licenseUrl: "https://www.landkreis-stade.de/" },
  { land: "Niedersachsen (Nordhorn)", data: "Bebauungspläne und sonstige Satzungsgebiete (Umringe + Plan-Scan/PDF)", credit: "Stadt Nordhorn", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.nordhorn.de/" },
  { land: "Niedersachsen (Wilhelmshaven)", data: "Bebauungspläne (Umringe + Plan-PDF)", credit: "Stadt Wilhelmshaven, Bauleitplanung", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.wilhelmshaven.de/" },
  { land: "Niedersachsen (Emden)", data: "Bebauungspläne (Umringe + Plan-PDF, Geoportal Emden)", credit: "Stadt Emden; Stadtwerke Emden GIS", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.emden.de/" },
  { land: "Niedersachsen (Lingen)", data: "Bebauungspläne (Umringe + Dokumentenseite)", credit: "Stadt Lingen (Ems), Fachdienst Stadtplanung", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.lingen.de/" },
  { land: "Niedersachsen (Landkreis Leer)", data: "Bauleitplan-Geltungsbereiche aller Gemeinden inkl. Stadt Leer (Umringe + Plan-PDF)", credit: "Landkreis Leer, GIS", license: "Nutzungsbedingungen des Landkreises", licenseUrl: "https://www.landkreis-leer.de/" },
  { land: "Niedersachsen (Bergen)", data: "Bauleitpläne (Umringe + Plan-PDF, NOLIS-Navigator)", credit: "Stadt Bergen", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.stadt-bergen.de/" },
  { land: "Niedersachsen (Verden)", data: "Bebauungspläne und Satzungen (Umringe + Plan-PDF)", credit: "Stadt Verden (Aller)", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.verden.de/" },
  { land: "Niedersachsen (Achim)", data: "Planauskunft (Umringe mit Namen)", credit: "Stadt Achim", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.achim.de/" },
  { land: "Niedersachsen (Landkreis Rotenburg)", data: "Bebauungspläne aller Gemeinden (Umringe über Geoportal Metropolregion Hamburg + Plan-PDF)", credit: "Landkreis Rotenburg (Wümme); Metropolregion Hamburg / LGV Hamburg", license: "Nutzungsbedingungen von Landkreis und MRH", licenseUrl: "https://www.lk-row.de/" },
  { land: "Niedersachsen (Landkreis Harburg)", data: "Bebauungspläne aller Gemeinden (Umringe + Plan-PDF)", credit: "Landkreis Harburg, Kreisentwicklung", license: "Nutzungsbedingungen des Landkreises", licenseUrl: "https://www.landkreis-harburg.de/" },
  { land: "Niedersachsen (Landkreis Lüchow-Dannenberg)", data: "Bebauungspläne und Satzungen (Umringe + Plan-Scan/PDF)", credit: "Landkreis Lüchow-Dannenberg", license: "Nutzungsbedingungen des Landkreises", licenseUrl: "https://www.luechow-dannenberg.de/" },
  { land: "Niedersachsen (Landkreis Helmstedt)", data: "Planauskunft der Kreisgemeinden (Umringe mit Namen)", credit: "Landkreis Helmstedt", license: "Nutzungsbedingungen des Landkreises", licenseUrl: "https://www.helmstedt.de/" },
  { land: "Niedersachsen (Landkreis Lüneburg)", data: "Bauleitpläne der Kreisgemeinden (Umringe mit Namen, MRH-Dienst)", credit: "Landkreis Lüneburg", license: "CC BY-NC-ND 4.0", licenseUrl: "https://creativecommons.org/licenses/by-nc-nd/4.0/" },
  { land: "Niedersachsen (Kreisdienste)", data: "Bebauungspläne der Landkreise Osterholz, Hildesheim, Wolfenbüttel, Nienburg, Hameln-Pyrmont, Holzminden, Goslar, Heidekreis, Aurich, Grafschaft Bentheim, Diepholz, Schaumburg (Teil) (Umringe, meist mit Plan-PDF)", credit: "Die jeweiligen Landkreise und Gemeinden", license: "Nutzungsbedingungen der Landkreise", licenseUrl: "https://www.niedersachsen.de/" },
  { land: "Niedersachsen (Städte)", data: "Bebauungspläne Northeim, Meppen, Papenburg, Twist", credit: "Stadt Northeim; Stadt Meppen; Stadt Papenburg; Gemeinde Twist", license: "Nutzungsbedingungen der Städte; Papenburg dl-de/zero-2.0", licenseUrl: "https://www.govdata.de/dl-de/zero-2-0" },
  { land: "Niedersachsen (GovConnect)", data: "Bebauungspläne und Satzungen von über 40 Gemeinden (XPlanung/INSPIRE/KDO)", credit: "Gemeinden über GovConnect (KDO)", license: "Datenlizenz Deutschland – Zero 2.0", licenseUrl: "https://www.govdata.de/dl-de/zero-2-0" },
  { land: "Niedersachsen (RIWA)", data: "Bebauungspläne der Gemeinden in den Landkreisen Cloppenburg, Vechta, Ammerland, Friesland, Oldenburg (vianovis)", credit: "Die jeweiligen Gemeinden; RIWA GmbH", license: "Nutzungsbedingungen der Gemeinden", licenseUrl: "https://www.riwagis.de/" },
  { land: "Niedersachsen (Delmenhorst)", data: "Bauleitpläne (Umringe + Planseite)", credit: "Stadt Delmenhorst, Stadtplanung", license: "Datenlizenz Deutschland – Namensnennung 2.0", licenseUrl: "https://www.govdata.de/dl-de/by-2-0" },
  { land: "Niedersachsen (Seelze)", data: "Bauleitpläne (o-sp.de Open Data)", credit: "Stadt Seelze", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { land: "Niedersachsen (Braunschweig)", data: "Bebauungsplankataster (Umringe + Plan-PDF)", credit: "Stadt Braunschweig, Geoportal", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://geoportal.braunschweig.de/" },
  { land: "Niedersachsen (Region Hannover)", data: "Bebauungspläne mit Namen und Plan-PDF: Barsinghausen, Burgdorf, Burgwedel, Gehrden, Laatzen, Ronnenberg, Sehnde, Springe, Uetze, Wedemark, Wennigsen, Wunstorf", credit: "die jeweiligen Städte und Gemeinden", license: "Nutzungsbedingungen der Kommunen", licenseUrl: "https://www.hannover.de/" },
  { land: "Saarland", data: "Bebauungspläne (INSPIRE Geplante Bodennutzung)", credit: "LVGL Saarland / Gemeinden", license: "Nutzung frei, Urheberrecht vorbehalten", licenseUrl: "https://geoportal.saarland.de/" },
  { land: "Bayern", data: "Bebauungspläne (DiPlanPortal)", credit: "DiPlanPortal Bayern / Gemeinden", license: "Nutzungsbedingungen des DiPlanPortals", licenseUrl: "https://portal.diplanung.de/" },
];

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
</main>
</body>
</html>`;
}
