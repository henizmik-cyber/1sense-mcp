/** /map/quellen — the full source and license list behind the map.
 * Several Länder license under CC BY 4.0 or dl-de/by-2.0, which require a
 * visible attribution; the map's attribution control links here. Keep this
 * list in step with the Länder actually loaded (see src/lib/coverage.ts). */

import { LAND_NAMES } from "./lib/coverage.js";
import { i18nHead } from "./lib/i18n-client.js";

interface Source {
  land: string;
  data: string;
  credit: string;
  license: string;
  licenseUrl: string;
  /** Bauleitplan source: listed on /map/quellen, not in parcel credits. */
  zoning?: boolean;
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
  // Bauleitpläne (Zoning-Layer; vollständiges Verzeichnis: docs/zoning-inventory.md)
  { zoning: true, land: "Hamburg", data: "Bauleitpläne (XPlanung; Festsetzungen für ca. 70 % der Pläne)",credit: "Freie und Hansestadt Hamburg, Behörde für Stadtentwicklung und Wohnen", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { zoning: true, land: "Schleswig-Holstein", data: "Bauleitpläne (XPlanung, Festsetzungen; nur an die Landesplattform gelieferte Pläne)", credit: "© GDI-SH / Gemeinden", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { zoning: true, land: "Bremen", data: "Bauleitpläne (XPlanung; überwiegend Umringe)", credit: "Stadtgemeinde Bremen, Die Senatorin für Bau, Mobilität und Stadtentwicklung", license: "CC-BY", licenseUrl: CC_BY },
  { zoning: true, land: "Sachsen-Anhalt", data: "Bauleitpläne (XPlanung, Festsetzungen)", credit: "GDI-LSA", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { zoning: true, land: "Nordrhein-Westfalen", data: "Bauleitpläne (Umringe + Plandokument-Links)", credit: "© Land NRW", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { zoning: true, land: "Rheinland-Pfalz", data: "Bebauungsplan-Umringe + Scan-Links", credit: "Zentrale Stelle GDI-RP", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { zoning: true, land: "Baden-Württemberg", data: "Bebauungsplan-Umringe (Teilabdeckung)", credit: "© Daten aus dem Geoportal Raumordnung Baden-Württemberg", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { zoning: true, land: "Berlin", data: "Bebauungsplanverfahren (Umringe + Scan-PDF)", credit: "Geoportal Berlin", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { zoning: true, land: "Brandenburg", data: "Rechtswirksame Bebauungspläne (Umringe)", credit: "Gemeinsame Landesplanungsabteilung Berlin-Brandenburg", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { zoning: true, land: "Mecklenburg-Vorpommern", data: "Bauleitpläne (Umringe + Bauportal-Link)", credit: "Ministerium für Inneres und Bau M-V", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { zoning: true, land: "Sachsen", data: "Bebauungsplan-Umringe", credit: "RAPIS Sachsen, Landesdirektion Sachsen", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { zoning: true, land: "Thüringen", data: "Bauleitpläne (Umringe + Plandokumente)", credit: "© GDI-Th", license: "CC BY 4.0", licenseUrl: CC_BY },
  { zoning: true, land: "Hessen (Kommunen und Kreise)", data: "Bebauungspläne Frankfurt, Wiesbaden, Kassel, Darmstadt, Gießen, Hanau, Fulda, Rodgau u. a.; Kreisdienste Kassel, Fulda, Wetterau, GDI-Südhessen, Nordhessen, Vogelsberg, Marburg-Biedenkopf; Regionalverband FrankfurtRheinMain (Umringe, meist mit Plan-PDF)", credit: "Die jeweiligen Städte, Gemeinden und Landkreise in Hessen", license: "überwiegend dl-de/by-2.0; teils nur nicht-kommerziell", licenseUrl: "https://www.govdata.de/dl-de/by-2-0" },
  { zoning: true, land: "Bayern (RIWA)", data: "Bebauungspläne der Landkreise und Gemeinden mit RIWA-GIS/vianovis (Umringe, Namen, Plan-PDF)", credit: "Die jeweiligen Landratsämter und Gemeinden; RIWA GmbH", license: "Nutzungsbedingungen der Landkreise und Gemeinden", licenseUrl: "https://www.riwagis.de/" },
  { zoning: true, land: "Niedersachsen, Hessen, Saarland, Bayern", data: "Bebauungsplan-Umringe (Zusammenstellung kommunaler Quellen)", credit: "Geltungsbereiche der Bauleitpläne in Deutschland © Minonexus GmbH (Zusammenstellung)", license: "CC BY 4.0", licenseUrl: CC_BY },
  { zoning: true, land: "Niedersachsen (Hannover)", data: "Rechtsverbindliche Bebauungspläne (Umringe + Plan-PDF)", credit: "Landeshauptstadt Hannover, Hannover-GIS", license: "Nutzungsbedingungen der Stadt Hannover", licenseUrl: "https://www.hannover-gis.de/GIS/?thema=3" },
  { zoning: true, land: "Niedersachsen (Langenhagen)", data: "Bebauungspläne (INSPIRE Geplante Bodennutzung, Plan-PDF)", credit: "Stadt Langenhagen", license: "CC BY 4.0", licenseUrl: CC_BY },
  { zoning: true, land: "Niedersachsen (Garbsen, Lehrte)", data: "Bebauungsplan-Umringe mit Namen (Garbsen mit Urkunde-PDF)", credit: "Stadt Garbsen; Stadt Lehrte", license: "Nutzungsbedingungen der Städte", licenseUrl: "https://www.garbsen.de/" },
  { zoning: true, land: "Niedersachsen (Pattensen, Hemmingen)", data: "Bebauungspläne (XPlanung, Plan-PDF)", credit: "Stadt Pattensen; Stadt Hemmingen", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { zoning: true, land: "Niedersachsen (Neustadt a. Rbge.)", data: "Bebauungsplan-Umringe mit Namen", credit: "Stadt Neustadt a. Rbge., Geoportal hannIT", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.neustadt-a-rbge.de/" },
  { zoning: true, land: "Niedersachsen (Hildesheim)", data: "Bebauungspläne (INSPIRE Geplante Bodennutzung, Plan-PDF)", credit: "Stadt Hildesheim", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { zoning: true, land: "Niedersachsen (Osnabrück)", data: "Bebauungspläne (Umringe + Plan-PDF)", credit: "Stadt Osnabrück, Fachdienst Geodaten", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { zoning: true, land: "Niedersachsen (Göttingen)", data: "Bebauungspläne (INSPIRE Geplante Bodennutzung, Plan-PDF)", credit: "Stadt Göttingen", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { zoning: true, land: "Niedersachsen (Wolfsburg)", data: "Bebauungsplanübersicht (Umringe + Plan-PDF)", credit: "Stadt Wolfsburg", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { zoning: true, land: "Niedersachsen (Oldenburg)", data: "Bebauungsplanauskunft (Umringe + Plan-PDF)", credit: "Stadt Oldenburg (Oldb)", license: "dl-de/zero-2.0 (Open-Data-Fassung)", licenseUrl: DL_ZERO },
  { zoning: true, land: "Niedersachsen (Celle)", data: "Bebauungspläne (Umringe + Plan-PDF)", credit: "Stadt Celle", license: "dl-de/zero-2.0", licenseUrl: DL_ZERO },
  { zoning: true, land: "Niedersachsen (Salzgitter)", data: "Bebauungspläne (Umringe + Plan-PDF)", credit: "Stadt Salzgitter", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.salzgitter.de/" },
  { zoning: true, land: "Niedersachsen (Goslar)", data: "Rechtskräftige Bebauungspläne (Umringe + Plan-PDF)", credit: "Stadt Goslar, Bauservice/Geodaten", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.goslar.de/" },
  { zoning: true, land: "Niedersachsen (Wolfenbüttel)", data: "Planauskunft (Umringe, Plan-PDF über den Landkreis)", credit: "Stadt Wolfenbüttel; Landkreis Wolfenbüttel, Abteilung Planung", license: "Nutzungsbedingungen von Stadt und Landkreis", licenseUrl: "https://www.wolfenbuettel.de/" },
  { zoning: true, land: "Niedersachsen (Hameln)", data: "Bebauungspläne und Änderungen (Umringe mit Namen)", credit: "Stadt Hameln, BürgerGIS", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.hameln.de/" },
  { zoning: true, land: "Niedersachsen (Cuxhaven)", data: "Bebauungspläne und Satzungen (Umringe + Plan-PDF)", credit: "Stadt Cuxhaven, GIS", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.cuxhaven.de/" },
  { zoning: true, land: "Niedersachsen (Stade)", data: "Bebauungspläne Hansestadt Stade (Umringe + Plan-PDF, NOLIS-Navigator)", credit: "Hansestadt Stade; Landkreis Stade", license: "Nutzungsbedingungen von Stadt und Landkreis", licenseUrl: "https://www.stadt-stade.info/" },
  { zoning: true, land: "Niedersachsen (Landkreis Stade)", data: "Bebauungspläne und Satzungen der kreisangehörigen Gemeinden (Umringe + Plan-PDF)", credit: "Landkreis Stade, Bebauungsplan-Bürgerportal", license: "Nutzungsbedingungen des Landkreises", licenseUrl: "https://www.landkreis-stade.de/" },
  { zoning: true, land: "Niedersachsen (Nordhorn)", data: "Bebauungspläne und sonstige Satzungsgebiete (Umringe + Plan-Scan/PDF)", credit: "Stadt Nordhorn", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.nordhorn.de/" },
  { zoning: true, land: "Niedersachsen (Wilhelmshaven)", data: "Bebauungspläne (Umringe + Plan-PDF)", credit: "Stadt Wilhelmshaven, Bauleitplanung", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.wilhelmshaven.de/" },
  { zoning: true, land: "Niedersachsen (Emden)", data: "Bebauungspläne (Umringe + Plan-PDF, Geoportal Emden)", credit: "Stadt Emden; Stadtwerke Emden GIS", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.emden.de/" },
  { zoning: true, land: "Niedersachsen (Lingen)", data: "Bebauungspläne (Umringe + Dokumentenseite)", credit: "Stadt Lingen (Ems), Fachdienst Stadtplanung", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.lingen.de/" },
  { zoning: true, land: "Niedersachsen (Landkreis Leer)", data: "Bauleitplan-Geltungsbereiche aller Gemeinden inkl. Stadt Leer (Umringe + Plan-PDF)", credit: "Landkreis Leer, GIS", license: "Nutzungsbedingungen des Landkreises", licenseUrl: "https://www.landkreis-leer.de/" },
  { zoning: true, land: "Niedersachsen (Bergen)", data: "Bauleitpläne (Umringe + Plan-PDF, NOLIS-Navigator)", credit: "Stadt Bergen", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.stadt-bergen.de/" },
  { zoning: true, land: "Niedersachsen (Verden)", data: "Bebauungspläne und Satzungen (Umringe + Plan-PDF)", credit: "Stadt Verden (Aller)", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.verden.de/" },
  { zoning: true, land: "Niedersachsen (Achim)", data: "Planauskunft (Umringe mit Namen)", credit: "Stadt Achim", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://www.achim.de/" },
  { zoning: true, land: "Niedersachsen (Landkreis Rotenburg)", data: "Bebauungspläne aller Gemeinden (Umringe über Geoportal Metropolregion Hamburg + Plan-PDF)", credit: "Landkreis Rotenburg (Wümme); Metropolregion Hamburg / LGV Hamburg", license: "Nutzungsbedingungen von Landkreis und MRH", licenseUrl: "https://www.lk-row.de/" },
  { zoning: true, land: "Niedersachsen (Landkreis Harburg)", data: "Bebauungspläne aller Gemeinden (Umringe + Plan-PDF)", credit: "Landkreis Harburg, Kreisentwicklung", license: "Nutzungsbedingungen des Landkreises", licenseUrl: "https://www.landkreis-harburg.de/" },
  { zoning: true, land: "Niedersachsen (Landkreis Lüchow-Dannenberg)", data: "Bebauungspläne und Satzungen (Umringe + Plan-Scan/PDF)", credit: "Landkreis Lüchow-Dannenberg", license: "Nutzungsbedingungen des Landkreises", licenseUrl: "https://www.luechow-dannenberg.de/" },
  { zoning: true, land: "Niedersachsen (Landkreis Helmstedt)", data: "Planauskunft der Kreisgemeinden (Umringe mit Namen)", credit: "Landkreis Helmstedt", license: "Nutzungsbedingungen des Landkreises", licenseUrl: "https://www.helmstedt.de/" },
  { zoning: true, land: "Niedersachsen (Landkreis Lüneburg)", data: "Bauleitpläne der Kreisgemeinden (Umringe mit Namen, MRH-Dienst)", credit: "Landkreis Lüneburg", license: "CC BY-NC-ND 4.0", licenseUrl: "https://creativecommons.org/licenses/by-nc-nd/4.0/" },
  { zoning: true, land: "Niedersachsen (Kreisdienste)", data: "Bebauungspläne der Landkreise Osterholz, Hildesheim, Wolfenbüttel, Nienburg, Hameln-Pyrmont, Holzminden, Goslar, Heidekreis, Aurich, Grafschaft Bentheim, Diepholz, Schaumburg (Teil) (Umringe, meist mit Plan-PDF)", credit: "Die jeweiligen Landkreise und Gemeinden", license: "Nutzungsbedingungen der Landkreise", licenseUrl: "https://www.niedersachsen.de/" },
  { zoning: true, land: "Niedersachsen (Städte)", data: "Bebauungspläne Northeim, Meppen, Papenburg, Twist", credit: "Stadt Northeim; Stadt Meppen; Stadt Papenburg; Gemeinde Twist", license: "Nutzungsbedingungen der Städte; Papenburg dl-de/zero-2.0", licenseUrl: "https://www.govdata.de/dl-de/zero-2-0" },
  { zoning: true, land: "Niedersachsen (GovConnect)", data: "Bebauungspläne und Satzungen von über 40 Gemeinden (XPlanung/INSPIRE/KDO)", credit: "Gemeinden über GovConnect (KDO)", license: "Datenlizenz Deutschland – Zero 2.0", licenseUrl: "https://www.govdata.de/dl-de/zero-2-0" },
  { zoning: true, land: "Niedersachsen (RIWA)", data: "Bebauungspläne der Gemeinden in den Landkreisen Cloppenburg, Vechta, Ammerland, Friesland, Oldenburg (vianovis)", credit: "Die jeweiligen Gemeinden; RIWA GmbH", license: "Nutzungsbedingungen der Gemeinden", licenseUrl: "https://www.riwagis.de/" },
  { zoning: true, land: "Niedersachsen (Delmenhorst)", data: "Bauleitpläne (Umringe + Planseite)", credit: "Stadt Delmenhorst, Stadtplanung", license: "Datenlizenz Deutschland – Namensnennung 2.0", licenseUrl: "https://www.govdata.de/dl-de/by-2-0" },
  { zoning: true, land: "Niedersachsen (Seelze)", data: "Bauleitpläne (o-sp.de Open Data)", credit: "Stadt Seelze", license: "dl-de/by-2.0", licenseUrl: DL_BY },
  { zoning: true, land: "Niedersachsen (Braunschweig)", data: "Bebauungsplankataster (Umringe + Plan-PDF)", credit: "Stadt Braunschweig, Geoportal", license: "Nutzungsbedingungen der Stadt", licenseUrl: "https://geoportal.braunschweig.de/" },
  { zoning: true, land: "Niedersachsen (Region Hannover)", data: "Bebauungspläne mit Namen und Plan-PDF: Barsinghausen, Burgdorf, Burgwedel, Gehrden, Laatzen, Ronnenberg, Sehnde, Springe, Uetze, Wedemark, Wennigsen, Wunstorf", credit: "die jeweiligen Städte und Gemeinden", license: "Nutzungsbedingungen der Kommunen", licenseUrl: "https://www.hannover.de/" },
  { zoning: true, land: "Saarland", data: "Bebauungspläne (INSPIRE Geplante Bodennutzung)", credit: "LVGL Saarland / Gemeinden", license: "Nutzung frei, Urheberrecht vorbehalten", licenseUrl: "https://geoportal.saarland.de/" },
  { zoning: true, land: "Bayern", data: "Bebauungspläne (DiPlanPortal)", credit: "DiPlanPortal Bayern / Gemeinden", license: "Nutzungsbedingungen des DiPlanPortals", licenseUrl: "https://portal.diplanung.de/" },
];

/** Required credits for the Länder whose parcels a result shows (by
 * Flurstückskennzeichen prefix), e.g. for the in-chat map's footer. */
export function creditsForLandPrefixes(prefixes: Iterable<string>): { land: string; credit: string; license: string; license_url: string }[] {
  const names = new Set([...prefixes].map((p) => LAND_NAMES[p]).filter(Boolean));
  return SOURCES.filter((s) => !s.zoning && names.has(s.land))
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
${i18nHead()}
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
    <tbody translate="no">
${rows}
    </tbody>
  </table>
  </div>
  <p style="margin-top:24px">Grundkarte: OpenFreeMap, © OpenMapTiles, Daten © OpenStreetMap-Mitwirkende.</p>
  <p style="margin-top:24px"><a href="/agb">AGB</a> · <a href="https://1sensedata.com/imprint">Impressum</a> · <a href="https://1sensedata.com/privacy">Datenschutz</a></p>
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
