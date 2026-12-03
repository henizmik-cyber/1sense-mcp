/**
 * English for the map, its print view and the sources page.
 *
 * The pages are written in German. In English mode a small script in <head>
 * translates text as it appears on the page (static HTML and everything the
 * page script builds later): a whole text first by exact match, then by
 * pattern, then known German phrases inside longer composed sentences.
 * Anything not in the dictionary stays German, so a missing entry never
 * breaks the page. Official source credits stay as their publishers give them.
 *
 * Language: ?lang=en|de (remembered), else the saved choice, else the
 * browser language (German → de, anything else → en).
 */

/** Exact German text → English. Keys are text as shown (entities decoded). */
export const EN: Record<string, string> = {
  // Navigation, rail, general
  "Standortdaten": "Location data", "Straßenansicht öffnen": "Open street view", "Kartenausschnitt": "map view",
  "bebaut": "built", "unbebaut": "vacant",
  "Angrenzende Flurstücke mit gleicher tatsächlicher Nutzung. Benachbarte Flurstücke haben meist verschiedene Eigentümer – kein Hinweis auf ein zusammen erwerbbares oder bebaubares Grundstück.":
    "Adjoining parcels with the same actual use. Neighbouring parcels usually have different owners – no indication of land that can be bought or built on together.",
  "← Zurück zu": "← Back to", "über 2.500 €/m²": "over 2,500 €/m²",
  "1Sense — Karten-Explorer": "1Sense — Map explorer", "1Sense — Quellen": "1Sense — Sources", "1Sense – Druckansicht": "1Sense – Print view",
  "Suche": "Search", "Filter": "Filter", "Gemerkt": "Saved", "Ebenen": "Layers", "Konto": "Account",
  "Quellen": "Sources", "Karte": "Map", "Satellit": "Satellite", "Schließen": "Close", "Zurück": "Back",
  "‹ Zurück": "‹ Back", "Weiter ›": "Next ›", "Speichern": "Save", "Suchen": "Search", "Alle": "All",
  "Drucken": "Print", "Zur Karte": "To the map", "← Zur Karte": "← To the map", "Verwalten": "Manage",
  "Zurücksetzen": "Reset", "Sortieren": "Sort", "Seitenleiste": "Sidebar", "Kartenebenen": "Map layers",
  "Kartenansicht": "Map view", "Kartenansicht wechseln": "Switch map view", "Vergrößern": "Enlarge",
  "Suche …": "Search …", "Nicht möglich.": "Not possible.", "keine": "none", "max": "max", "min": "min",
  "nicht verfügbar": "not available", "nicht betroffen": "not affected", "Alle zeigen": "Show all",
  "Alle Treffer zeigen": "Show all results", "Quellen & Lizenzen": "Sources & licences",
  "Legende auf- oder zuklappen": "Show or hide the legend", "Klicken für den ganzen Hinweis": "Click for the full note",
  "Gerade nicht erreichbar. Bitte erneut versuchen.": "Not reachable right now. Please try again.",
  "Daten konnten nicht geladen werden. Bitte später erneut versuchen.": "Data could not be loaded. Please try again later.",
  "Daten konnten nicht geladen werden.": "Data could not be loaded.",
  "Zum Auflisten näher heranzoomen.": "Zoom in to list parcels.",
  "Näher heranzoomen, um Flurstücke zu sehen und auszuwählen.": "Zoom in to see and select parcels.",

  // Search bar
  "Adresse, Ort, Flurstück – oder z. B. „Parkplätze ab 1 ha in Köln“": "Address, place, parcel – or e.g. “car parks from 1 ha in Cologne”",
  "Suche: Adresse, Ort, Flurstückskennzeichen oder eine Suche in Worten": "Search: address, place, parcel ID or a search in words",
  "Als Suchauftrag ausführen": "Run as a search", "Suche in Worten": "Search in words",
  "Suche nicht möglich.": "Search not possible.",
  "Suche nicht möglich. Bitte später erneut versuchen.": "Search not possible. Please try again later.",
  "Keine passenden Flurstücke gefunden.": "No matching parcels found.", "Keine passenden Flurstücke": "No matching parcels",
  "Ergebnis konnte nicht geladen werden.": "The result could not be loaded.",
  "Suchergebnisse": "Search results", "Suchergebnis schließen": "Close search results",
  "Suchergebnisse als Tabelle": "Search results as a table", "Liste exportieren (CSV)": "Export list (CSV)",
  "Nächstes Ergebnis": "Next result", "Vorheriges Ergebnis": "Previous result", "aus der Chat-Suche": "from the chat search",
  "Ergebnissen": "results", "Suche gespeichert.": "Search saved.", "Standort nicht verfügbar": "Location not available",
  "Umkreissuche": "Radius search", "Umkreis entfernen": "Remove radius", "Umkreis in Kilometern": "Radius in kilometres",
  "Klick zeigt das Flurstück auf der Karte, Doppelklick öffnet die Details.": "Click shows the parcel on the map, double-click opens the details.",
  "Mehr als 100 Treffer im Ausschnitt – Filter verfeinern oder näher heranzoomen.": "More than 100 results in view – refine the filters or zoom in.",
  "Über 25 km nach Entfernung sortiert.": "Beyond 25 km, sorted by distance.",
  "Tageslimit für Abfragen erreicht. Morgen geht es weiter — oder Early Access anfordern.": "Daily request limit reached. It continues tomorrow — or request Early Access.",

  // Filter panel
  "Fläche (m²)": "Area (m²)", "Fläche": "Area", "Größe": "Size", "ab": "from", "ha": "ha", "km": "km", "5 km": "5 km",
  "Bebaut": "Built", "Unbebaut": "Vacant", "Nutzung": "Use", "Nutzung (BRW-Zone)": "Use (land-value zone)",
  "Tatsächliche Nutzung": "Actual use", "Tatsächliche Nutzung (ALKIS)": "Actual use (ALKIS)",
  "Zusammenhängend": "Contiguous", "Zusammenhängend gleiche Nutzung ab (ha)": "Contiguous same use from (ha)",
  "Bodenrichtwerte": "Land values", "Bodenrichtwert (€/m²)": "Land value (€/m²)", "Bodenwert geschätzt (€)": "Estimated land value (€)",
  "Bodenwert geschätzt": "Estimated land value", "Bodenwert (geschätzt)": "Land value (estimated)",
  "Sortierung im Ausschnitt": "Sort within view", "Fläche, absteigend": "Area, largest first",
  "Bodenrichtwert, absteigend": "Land value, highest first", "Bodenwert geschätzt, absteigend": "Estimated land value, highest first",
  "Geschossfläche geschätzt, absteigend": "Estimated floor area, largest first", "Entfernung, nächstes zuerst": "Distance, nearest first",
  "Umspannwerk, nächstes zuerst": "Substation, nearest first", "Gespeicherte Filter": "Saved filters", "Gespeicherte Filter …": "Saved filters …",
  "Name für diesen Filter": "Name for this filter", "Noch keine gespeicherten Filter": "No saved filters yet",
  "Markiert passende Flurstücke im Kartenausschnitt (ab Zoom 13).": "Highlights matching parcels in the map view (from zoom 13).",
  "Für Standortfilter näher heranzoomen (max. ca. 70 × 110 km).": "Zoom in for location filters (max. approx. 70 × 110 km).",
  "für Flurstücke ab 0,5 ha": "for parcels from 0.5 ha", "ab 0,5 ha": "from 0.5 ha",
  "Nur Flurstücke ab 0,5 ha; Netzdaten aus OpenStreetMap": "Parcels from 0.5 ha only; grid data from OpenStreetMap",
  "Eigentümer": "Owner", "Eigentümertyp": "Owner type", "Portfoliogröße": "Portfolio size", "Registerstatus": "Register status",
  "Objektgesellschaft (SPV)": "Special purpose vehicle (SPV)",
  "Eigentümerfilter – Gesellschaftsform, Objektgesellschaften, Portfolios und Registerstatus – sind Teil des Early Access.":
    "Owner filters – legal form, SPVs, portfolios and register status – are part of Early Access.",
  "Abdeckung und Hinweise:": "Coverage and notes:",
  "Umspannwerk ≤": "Substation ≤", "Umspannwerk ab 110 kV (Farbe = Spannung)": "Substation from 110 kV (colour = voltage)",
  "ohne Wasserschutz": "no water protection", "ohne Überschwemmungsgebiet": "no flood zone",
  "ohne Landschaftsschutz": "no landscape protection", "ohne Naturschutz/Natura 2000": "no nature reserve / Natura 2000",
  "Nutzungsart der Bodenrichtwertzone, nicht die tatsächliche Nutzung": "Use type of the land-value zone, not the actual use",
  "Heutige Nutzung laut Liegenschaftskataster (ALKIS) – kein Planungsrecht, keine Aussage darüber, was gebaut werden darf":
    "Current use according to the cadastre (ALKIS) – not planning law, says nothing about what may be built",
  "Fläche des Flurstücks zusammen mit angrenzenden Flurstücken gleicher tatsächlicher Nutzung. Angrenzend heißt nicht derselbe Eigentümer.":
    "Area of the parcel together with adjoining parcels of the same actual use. Adjoining does not mean the same owner.",
  "Überwiegende Nutzung des Flurstücks; „Parkplatz“ auch, wenn er ein Fünftel oder mehr einnimmt. Für Bayern gibt es keine offenen Flurstücke; die Nutzung zeigt dort die eigene Ebene „Nutzung“.":
    "Predominant use of the parcel; “car park” also when it covers a fifth or more. Bavaria has no open parcels; there the separate “Use” layer shows land use.",
  "Nutzung = Nutzungsart der Bodenrichtwertzone. Bodenwert = Fläche × Bodenrichtwert, kein Kaufpreis. Bebauung und Geschossfläche (3 m je Geschoss) aus LoD2-Gebäudemodellen; für Thüringen noch nicht verfügbar. Standortfilter: Umspannwerke © OpenStreetMap-Mitwirkende (ODbL); Schutzgebiete © BfN (nicht für Planungszwecke); Wasserschutz-/Überschwemmungsgebiete © WasserBLIcK/BfG und Länder. Freie Netzanschlusskapazität ist nicht öffentlich.":
    "Use = use type of the land-value zone. Land value = area × standard land value, not a purchase price. Buildings and floor area (3 m per storey) from LoD2 building models; not yet available for Thuringia. Location filters: substations © OpenStreetMap contributors (ODbL); protected areas © BfN (not for planning purposes); water protection / flood zones © WasserBLIcK/BfG and Länder. Free grid connection capacity is not public.",

  // Use classes (land-value zones and actual use)
  "Wohnen": "Residential", "Gewerbe": "Commercial", "Gemischt": "Mixed", "Sonstige": "Other", "Landwirtschaft": "Agriculture",
  "Wald": "Forest", "Gehölz": "Woodland", "Wald, Gehölz": "Forest, woodland", "Wald / Gehölz": "Forest / woodland",
  "Gewässer": "Water", "Grünland": "Grassland", "Hofstelle": "Farmstead", "Parkplatz": "Car park", "Straße": "Road",
  "Straße / Weg": "Road / path", "Straßenverkehr": "Road traffic", "Gemeinbedarf": "Public facilities", "Sonderfläche": "Special area",
  "Sondergebiet": "Special zone", "Wohnbaufläche": "Residential area", "Industrie und Gewerbe": "Industry and commerce",
  "Industrie & Gewerbe": "Industry & commerce", "Industrie- und Gewerbefläche": "Industrial and commercial area",
  "Handel und Dienstleistung": "Retail and services", "Handel & Dienstleistung": "Retail & services",
  "Lager & Logistik": "Warehousing & logistics", "Freizeit & Grün": "Leisure & green", "Öffentliche Zwecke": "Public purposes",
  "Öffentlich geprägt": "Public character", "Ver-/Entsorgung": "Utilities", "Ver- und Entsorgung": "Utilities",
  "Sport, Freizeit, Grünanlage": "Sport, leisure, park", "Sport-, Freizeit- und Erholungsfläche": "Sport, leisure and recreation area",
  "Fläche gemischter Nutzung": "Mixed-use area", "Fläche besonderer funktionaler Prägung": "Area of special function",
  "Unland/Vegetationslose Fläche": "Wasteland / unvegetated area", "Fließgewässer": "Watercourse", "Stehendes Gewässer": "Standing water",
  "Nutzungsfläche": "Land-use area", "Nutzung Bayern (ALKIS)": "Use Bavaria (ALKIS)",
  "Tatsächliche Nutzung in Bayern (ALKIS) – Nutzungsflächen, keine Flurstücke": "Actual use in Bavaria (ALKIS) – land-use areas, not parcels",

  // Layers panel
  "Flurstücke": "Parcels", "Flurstück": "Parcel", "B-Pläne": "Zoning plans", "Stromnetz": "Power grid", "Erzeugung": "Generation",
  "Schutzgebiete": "Protected areas", "Bebauung (3D-Gebäudemodelle)": "Buildings (3D models)",
  "Bodenrichtwerte färben die Flurstücke nach dem amtlichen Wert je m². Stromnetz, Erzeugung und Schutzgebiete sind Standortebenen aus offenen Quellen.":
    "Land values colour parcels by the official value per m². Power grid, generation and protected areas are location layers from open sources.",
  "Erzeugungseinheiten ab 1 MW (Marktstammdatenregister)": "Generating units from 1 MW (Marktstammdatenregister)",
  "Erzeugung (Marktstammdatenregister)": "Generation (Marktstammdatenregister)", "Stromnetz (OpenStreetMap)": "Power grid (OpenStreetMap)",
  "über 2.500": "over 2,500", "> 2.500": "> 2,500", "< 50": "< 50",
  "Darüberfahren oder antippen zeigt Details. Freie Netzanschlusskapazität ist nicht öffentlich.":
    "Hover or tap for details. Free grid connection capacity is not public.",
  "Einheiten ab 1 MW in Betrieb, Kreisgröße = Leistung. Kleinere Anlagen (z. B. Dach-Photovoltaik) sind nicht enthalten. Ab 50 MW überall, ab 10 MW ab mittlerer Zoomstufe, alle beim Heranzoomen.":
    "Units from 1 MW in operation, circle size = capacity. Smaller plants (e.g. rooftop solar) are not included. From 50 MW everywhere, from 10 MW at medium zoom, all when zoomed in.",
  "Bayern stellt Flurstücke nicht als offene Daten bereit:": "Bavaria does not publish parcels as open data:",
  "Bayern stellt Flurstücke nicht als offene Daten bereit: hier gibt es keine": "Bavaria does not publish parcels as open data: here there is no",
  "Flurstücksnummer, keine Flurstücksfläche und keinen Bodenrichtwert. Die Grenzen sind nur als": "parcel number, no parcel area and no land value. The boundaries can only be seen as a",
  "Kartenbild zu sehen (Parzellarkarte, zur Maßentnahme nur bedingt geeignet).": "map image (parcel map, of limited use for measuring).",
  "Grenzen nur als Kartenbild. Ein Klick zeigt die tatsächliche Nutzung der Fläche.": "Boundaries only as a map image. A click shows the actual use of the area.",
  "nur als Kartenbild (ab Zoom 16 in der Karte)": "only as a map image (from zoom 16 on the map)",
  "Höchstspannung": "Extra-high voltage", "Übertragungsnetz": "Transmission grid", "Freileitung": "Overhead line", "Kabel": "Cable",
  "Übergang Freileitung/Kabel": "Overhead line/cable transition", "Gleichstrom (HGÜ)": "Direct current (HVDC)",
  "380 kV und mehr": "380 kV and above", "60 bis unter 110 kV": "60 to under 110 kV", "Umspannwerk": "Substation",
  "Energieträger": "Energy source", "Kohle, Gas, Öl": "Coal, gas, oil", "Klärschlamm": "Sewage sludge",
  "Klärschlamm-Einheit": "Sewage sludge unit", "Mineralöl-Einheit": "Mineral oil unit", "Mineralölprodukte": "Mineral oil products",
  "nicht biogener Abfall": "non-biogenic waste", "Standort (Rechenzentrum)": "Location (data centre)",
  "Register ohne Koordinaten – ungefähr, Mitte des Kreises": "Register without coordinates – approximate, centre of the district",
  "Register ohne Koordinaten – ungefähr, Mitte der Gemeinde": "Register without coordinates – approximate, centre of the municipality",
  "Register ohne Koordinaten – beim zugehörigen Kraftwerk in OpenStreetMap eingezeichnet": "Register without coordinates – drawn at the matching power plant in OpenStreetMap",
  "Überschwemmungsgebiet": "Flood zone",

  // Parcel panel
  "Flurstück-Details": "Parcel details", "Gemeinde": "Municipality", "Kreis": "District", "Gemarkung": "Cadastral district",
  "Flur": "Flur", "Bodenrichtwert": "Land value", "Stichtag": "Reference date", "Weitere Zone": "Further zone",
  "Gebäude": "Buildings", "Gebäude (3D)": "Buildings (3D)", "Gebäude (ausgewählt)": "Building (selected)", "Geschossfläche": "floor area",
  "Grundfläche": "Footprint", "Höhe (LoD2)": "Height (LoD2)", "LoD2-Gebäudeteil": "LoD2 building part", "Flurstück · Gebäude": "Parcel · Building",
  "vom Gebäude": "from the building", "vom Flurstücksmittelpunkt": "from the parcel centre", "Fläche (Kataster)": "Area (cadastre)",
  "(Kataster)": "(cadastre)", "(BRW-Zone)": "(land-value zone)", "% der Fläche": "% of the area",
  "Fläche × Bodenrichtwert – eine Schätzung, kein Preis": "Area × land value – an estimate, not a price",
  "Gebäudeteil aus dem amtlichen LoD2-Modell;": "Building part from the official LoD2 model;",
  "Geschosse bei 3 m je Geschoss geschätzt, Geschossfläche = Grundfläche × Geschosse.": "storeys estimated at 3 m per storey, floor area = footprint × storeys.",
  "Kein Flurstück unter diesem Gebäude gefunden.": "No parcel found under this building.",
  "Flurstücke einblenden, um das Flurstück unter dem Gebäude zu sehen.": "Show parcels to see the parcel under the building.",
  "Zu diesem Flurstück liegen keine Daten vor.": "There is no data for this parcel.",
  "Druckansicht / PDF": "Print view / PDF", "Druckansicht (kein amtlicher Auszug)": "Print view (not an official extract)",
  "☆ Merken": "☆ Save", "★ Gemerkt": "★ Saved", "Lade Daten …": "Loading data …",
  "Wem gehört dieses Grundstück?": "Who owns this property?",
  "Die Eigentümerkette – vom Flurstück bis zur Gesellschaft, die dahintersteht – ist Teil des Early Access.":
    "The ownership chain – from the parcel to the company behind it – is part of Early Access.",
  "Early Access anfordern": "Request Early Access", "Early Access": "Early Access",
  "Quellen: amtliche Liegenschaftskataster und Bodenrichtwerte der Länder ·": "Sources: official cadastres and land values of the Länder ·",
  ". Keine Eigentümerdaten auf dieser Karte.": ". No owner data on this map.",
  "Zusammenhängend gleiche Nutzung": "Contiguous same use", "Flurstücke gleicher Nutzung ·": "parcels of the same use ·",
  "Nutzungsfläche, kein Flurstück: eine Fläche": "Land-use area, not a parcel: one area",
  "kann mehrere Flurstücke umfassen und ein Flurstück mehrere Nutzungen. Quelle: Bayerische": "can span several parcels and one parcel several uses. Source: Bayerische",

  // Zoning section
  "Bauleitplanung": "Zoning", "B-Plan": "Zoning plan", "F-Plan": "Land-use plan", "Status": "Status", "Rechtskraft": "In force since",
  "Art der Nutzung": "Type of use", "GRZ": "GRZ (site coverage)", "GFZ": "GFZ (floor area ratio)", "Vollgeschosse": "Full storeys",
  "Inhalt": "Content", "nicht offen digitalisiert": "not openly digitised", "Plan ansehen": "View plan",
  "ohne Namen in der Quelle": "unnamed in the source", "keine offenen Plandaten an diesem Punkt": "no open plan data at this point",
  "Kein Treffer heißt nicht, dass kein Plan existiert –": "No match does not mean that no plan exists –",
  "nicht alle Länder und Kommunen veröffentlichen Bauleitpläne als offene Daten.": "not all Länder and municipalities publish zoning plans as open data.",
  "Reines Wohngebiet": "Pure residential zone", "Allgemeines Wohngebiet": "General residential zone", "Besonderes Wohngebiet": "Special residential zone",
  "Kleinsiedlungsgebiet": "Small settlement zone", "Dorfgebiet": "Village zone", "Mischgebiet": "Mixed zone", "Urbanes Gebiet": "Urban zone",
  "Kerngebiet": "Core zone", "Gewerbegebiet": "Commercial zone", "Industriegebiet": "Industrial zone",

  // Grid & location section
  "An diesem Punkt": "At this point", "Art": "Type", "Betreiber": "Operator", "Name": "Name", "Leistung": "Capacity",
  "Spannung": "Voltage", "Spannungsebene": "Voltage level", "Stromart": "Current type", "Hochspannung": "High voltage",
  "Konverterstation": "Converter station", "Schaltanlage": "Switchgear", "Standort laut Register": "Location per register",
  "Erzeugungseinheit": "Generating unit", "Windenergieanlage": "Wind turbine", "Photovoltaikanlage": "Solar PV plant",
  "Solare Strahlungsenergie": "Solar", "Wind": "Wind", "Wasser": "Hydro", "Biomasse": "Biomass", "Braunkohle": "Lignite",
  "Steinkohle": "Hard coal", "Erdgas": "Natural gas", "Geothermie": "Geothermal", "Abfall-Einheit": "Waste unit",
  "Biomasse-Einheit": "Biomass unit", "Braunkohle-Einheit": "Lignite unit", "Erdgas-Einheit": "Natural gas unit",
  "Geothermie-Einheit": "Geothermal unit", "Steinkohle-Einheit": "Hard coal unit", "Wasserkraft-Einheit": "Hydropower unit",
  "Eine Einheit im Marktstammdatenregister (z. B. eine Windturbine, ein Kraftwerksblock), in Betrieb. Datenquelle: Marktstammdatenregister, © Bundesnetzagentur (dl-de/by-2.0). Freie Netzanschlusskapazität ist nicht öffentlich.":
    "One unit in the Marktstammdatenregister (e.g. a wind turbine, a power plant block), in operation. Data source: Marktstammdatenregister, © Bundesnetzagentur (dl-de/by-2.0). Free grid connection capacity is not public.",
  "Netz & Standort": "Grid & location", "Anfrage beim Übertragungsnetzbetreiber:": "Request to the transmission system operator:",
  "(voraussichtlich zuständig)": "(probably responsible)", "Freie Netzanschlusskapazität ist nicht öffentlich.": "Free grid connection capacity is not public.",
  "Freie Netzanschlusskapazität ist nicht öffentlich –": "Free grid connection capacity is not public –",
  "; unter 110 kV beim örtlichen Verteilnetzbetreiber. Umspannwerke © OpenStreetMap-Mitwirkende (ODbL);": "; below 110 kV at the local distribution system operator. Substations © OpenStreetMap contributors (ODbL);",
  "Schutzgebiete © BfN (nicht für Planungszwecke); Wasserschutz/Hochwasser © WasserBLIcK/BfG und Länder;": "Protected areas © BfN (not for planning purposes); water protection/flooding © WasserBLIcK/BfG and Länder;",
  "(dl-de/by-2.0). Freie Netzanschlusskapazität ist nicht öffentlich.": "(dl-de/by-2.0). Free grid connection capacity is not public.",
  "erlaubnis- und gebührenfrei": "free of charge and without permission",

  // Street view
  "Straßenansicht": "Street view", "Suche Straßenbilder …": "Looking for street images …",
  "Keine offenen Straßenbilder im Umkreis von 80 m": "No open street images within 80 m", "(geprüft:": "(checked:",
  "In der Straße umsehen ›": "Look around in the street ›", "Größer ansehen ›": "View larger ›",
  "Bild konnte nicht geladen werden": "The image could not be loaded", "Bild konnte nicht geladen werden.": "The image could not be loaded.",
  "Dieses Bild ist nicht verfügbar.": "This image is not available.", "Der 360°-Viewer konnte nicht geladen werden.": "The 360° viewer could not be loaded.",
  "(Urheber auf der Bildseite),": "(author on the image page),",
  ". Gesichter und Kennzeichen macht der Anbieter unkenntlich.": ". The provider blurs faces and number plates.",
  "Norden": "north", "Nordosten": "north-east", "Osten": "east", "Südosten": "south-east", "Süden": "south",
  "Südwesten": "south-west", "Westen": "west", "Nordwesten": "north-west",

  // Saved panel
  "Gemerkte Flurstücke, Suchen und Filter": "Saved parcels, searches and filters",
  "Mit einem kostenlosen Konto merken Sie sich Flurstücke, Suchen und Filter.": "With a free account you can save parcels, searches and filters.",
  "Noch keine. Im Flurstück „Merken“ wählen.": "None yet. Choose “Save” on a parcel.",
  "Noch keine. In einer Ergebnisliste „Speichern“ wählen.": "None yet. Choose “Save” in a result list.",
  "Noch keine. Im Filter einen Namen eingeben und „Speichern“.": "None yet. Enter a name in the filter and choose “Save”.",
  "Speichern nicht möglich.": "Saving not possible.", "Löschen nicht möglich.": "Deleting not possible.", "Filter gespeichert.": "Filter saved.",

  // Account panel
  "Anmelden": "Sign in", "Abmelden": "Sign out", "Abo": "Subscription", "Anmeldung & Sicherheit": "Sign-in & security",
  "Konto und gespeicherte Daten löschen": "Delete account and saved data", "Konto gelöscht.": "Account deleted.",
  "Ein kostenloses Konto merkt sich Flurstücke, Suchen und Filter und erlaubt 30 statt 5 Suchen in Worten pro Tag.":
    "A free account saves parcels, searches and filters and allows 30 instead of 5 searches in words per day.",
  "Mehr Textsuchen pro Tag mit dem Abo.": "More text searches per day with the subscription.", "Ihr Abo ist aktiv.": "Your subscription is active.",
  "Abo abschließen": "Subscribe", "Abo verwalten": "Manage subscription", "Anmeldung gerade nicht möglich.": "Sign-in not possible right now.",
  "Eigentümerdaten sind nicht Teil des Kontos, sondern des": "Owner data is not part of the account but of",
  ". Für das Abo gelten unsere": ". The subscription is subject to our",
  "Konto, gespeicherte Suchen, Filter und gemerkte Flurstücke endgültig löschen? Das lässt sich nicht rückgängig machen.":
    "Permanently delete the account, saved searches, filters and saved parcels? This cannot be undone.",
  "Sprache": "Language", "Deutsch": "Deutsch", "English": "English",

  // Sign-in prompt after a few parcels
  "Weiter mit kostenlosem Konto": "Continue with a free account", "Kostenlos anmelden": "Sign up for free",
  "Weiter mit 1Sense Pro": "Continue with 1Sense Pro", "1Sense Pro ansehen": "See 1Sense Pro",
  // Payment popup
  "1Sense Pro": "1Sense Pro", "Jährlich": "Yearly", "Monatlich": "Monthly",
  "Eigentümerketten: vom Flurstück bis zur Gesellschaft, die dahintersteht": "Ownership chains: from the parcel to the company behind it",
  "Firmenportfolios und Objektgesellschaften": "Company portfolios and special purpose vehicles",
  "200 statt 30 Suchen in Worten pro Tag (gilt sofort)": "200 instead of 30 searches in words per day (applies at once)",
  "Die Eigentümerdaten schalten wir nach der Zahlung von Hand für Ihr Konto frei und melden uns dazu per E-Mail.":
    "We unlock owner data for your account by hand after payment and confirm it by email.",
  "Für Unternehmen, mit Rechnung. Zahlen per Kreditkarte, SEPA-Lastschrift, PayPal, Klarna, Apple Pay oder Google Pay – Stripe zeigt die Zahlarten, die für Ihr Konto und Gerät verfügbar sind.":
    "For businesses, with invoice. Pay by credit card, SEPA direct debit, PayPal, Klarna, Apple Pay or Google Pay – Stripe shows the methods available for your account and device.",
  "Das Abo gehört zu Ihrem 1Sense-Konto. Bitte melden Sie sich an oder legen Sie ein Konto an – danach geht es hier mit der Zahlung weiter.":
    "The subscription belongs to your 1Sense account. Please sign in or create an account – payment continues here afterwards.",
  "Anmelden und weiter": "Sign in and continue",
  "Bezahlung über Stripe – die Zahlungsdaten geben Sie direkt bei Stripe ein, wir erhalten sie nicht. Abrechnung jährlich oder monatlich; verwalten lässt sich das Abo im Konto unter „Abo verwalten“. Es gelten unsere":
    "Payment via Stripe – you enter your payment details directly with Stripe; we never receive them. Billed yearly or monthly; manage the subscription in your account under “Manage subscription”. Our",
  "AGB": "terms (German)", ". Lieber erst sprechen?": " apply. Rather talk first?", "Early Access ohne Abo anfragen": "Request Early Access without a subscription",
  "Bezahlung gerade nicht möglich.": "Payment not possible right now.", "Abrechnung": "Billing",
  "Zahlung abgeschlossen": "Payment complete", "Danke!": "Thank you!", "Ihr Abo ist abgeschlossen.": "Your subscription is complete.",
  "Die höheren Limits gelten, sobald Stripe die Zahlung bestätigt hat – meist nach wenigen Sekunden. Die Eigentümerdaten schalten wir von Hand für Ihr Konto frei und melden uns per E-Mail":
    "The higher limits apply as soon as Stripe confirms the payment – usually within seconds. We unlock owner data for your account by hand and confirm it by email",
  "Danke! Das Abo ist aktiv, sobald Stripe die Zahlung bestätigt hat. Die Eigentümerdaten schalten wir von Hand frei und melden uns per E-Mail.":
    "Thank you! The subscription is active as soon as Stripe confirms the payment. We unlock owner data by hand and confirm it by email.",
  "Ihr Abo ist bereits aktiv.": "Your subscription is already active.",

  // Credits
  "© OpenStreetMap-Mitwirkende": "© OpenStreetMap contributors",
  "© OpenStreetMap-Mitwirkende · Luftbilder: Vermessungsverwaltungen der Länder, BKG": "© OpenStreetMap contributors · Aerial images: survey offices of the Länder, BKG",
  "Satellit: Europäische Union, enthält veränderte Copernicus-Sentinel-Daten (BKG)": "Satellite: European Union, contains modified Copernicus Sentinel data (BKG)",
  "Stromnetz: © OpenStreetMap-Mitwirkende (ODbL), Angaben ohne Gewähr.": "Power grid: © OpenStreetMap contributors (ODbL), without guarantee.",

  // Server messages (API errors and alerts)
  "Bitte anmelden.": "Please sign in.", "Bitte anmelden, um zu speichern.": "Please sign in to save.", "Nicht erlaubt.": "Not allowed.",
  "Ungültige Anfrage.": "Invalid request.", "Unbekanntes Flurstück.": "Unknown parcel.", "Unbekanntes Suchergebnis.": "Unknown search result.",
  "Dieses Suchergebnis gibt es nicht mehr.": "This search result no longer exists.", "Noch kein Abo vorhanden.": "No subscription yet.",
  "Name und Filter fehlen oder sind zu groß.": "Name and filter are missing or too large.",
  "Bitte eine Suche eingeben, z. B. „Parkplätze ab 3 ha in Köln“.": "Please enter a search, e.g. “car parks from 3 ha in Cologne”.",
  "Die Textsuche ist für heute ausgelastet. Die Filter der Karte funktionieren weiter.": "Text search is at capacity for today. The map filters keep working.",
  "Diese Suche konnte nicht ausgewertet werden.": "This search could not be understood.",
  "Die Suche konnte gerade nicht ausgewertet werden. Bitte gleich noch einmal versuchen.": "The search could not be processed just now. Please try again in a moment.",
  "Das sieht nicht nach einer Flächensuche aus. Beispiel: „Gewerbeflächen ab 2 ha bei Bielefeld“.": "That does not look like a land search. Example: “commercial land from 2 ha near Bielefeld”.",
  "Bitte einen Ort nennen oder die Karte auf das Gebiet zoomen.": "Please name a place or zoom the map to the area.",
  "Eigentümer- und Firmendaten sind Teil des Early Access und hier nicht durchsuchbar.": "Owner and company data are part of Early Access and cannot be searched here.",
  "Für dieses Konto gibt es bereits ein Abo – „Abo verwalten“ öffnet das Kundenportal.": "This account already has a subscription – “Manage subscription” opens the customer portal.",
  "Stripe ist gerade nicht erreichbar. Bitte in einer Minute erneut versuchen.": "Stripe is not reachable right now. Please try again in a minute.",
  "Bezahlung ist noch nicht eingerichtet.": "Payment is not set up yet.", "Preis gerade nicht abrufbar.": "Price not available right now.",
  "Solange ein Abo besteht, bleibt das Konto bestehen. Kündigen Sie unter „Abo verwalten“; nach dem Ende des Abos lässt sich das Konto löschen.":
    "While a subscription exists the account stays. Cancel under “Manage subscription”; after it ends the account can be deleted.",
  "Gespeicherte Daten sind gelöscht; das Login konnte nicht entfernt werden. Bitte erneut versuchen.": "Saved data is deleted; the login could not be removed. Please try again.",
  "Die Suche per Text ist noch nicht eingerichtet.": "Text search is not set up yet.",

  // Print view
  "Karte wird geladen …": "Loading map …", "Drucken / als PDF speichern": "Print / save as PDF",
  "Flurstücksübersicht aus offenen Daten": "Parcel overview from open data",
  "Kein amtlicher Auszug aus dem Liegenschaftskataster.": "Not an official extract from the cadastre.",
  "Zusammenstellung offener Geodaten durch 1Sense, ohne Gewähr. Für rechtsverbindliche Angaben gilt allein der amtliche Nachweis des zuständigen Katasteramts.":
    "Compilation of open geodata by 1Sense, without guarantee. For legally binding information only the official record of the responsible cadastral office applies.",
  "Hintergrund: © OpenStreetMap-Mitwirkende, OpenFreeMap": "Background: © OpenStreetMap contributors, OpenFreeMap",
  "Bereit. Im Druckdialog „Als PDF speichern“ wählen.": "Ready. Choose “Save as PDF” in the print dialog.",
  "Flurstück nicht gefunden.": "Parcel not found.", "Flurstückskennzeichen": "Parcel ID", "Flur / Flurstück": "Flur / parcel",
  "Gebäude (3D-Modell)": "Buildings (3D model)", "nicht offen veröffentlicht": "not openly published",
  "Keine Lage für dieses Flurstück.": "No location for this parcel.", "Suchergebnis nicht verfügbar.": "Search result not available.",
  "Keine Lage für diese Ergebnisse.": "No location for these results.", "Kein Flurstück oder Suchergebnis angegeben.": "No parcel or search result given.",
  "BRW €/m²": "Land value €/m²", "Quellen:": "Sources:",
  "Bodenwert = Fläche × Bodenrichtwert, eine Schätzung, kein Kaufpreis. Tatsächliche Nutzung und Gebäude sind abgeleitete Angaben, kein Planungsrecht.":
    "Land value = area × standard land value, an estimate, not a purchase price. Actual use and buildings are derived information, not planning law.",
  "Diese Übersicht enthält keine Eigentümerangaben.": "This overview contains no owner information.",

  // Sources page
  "Quellen & Lizenzen ": "Sources & licences ", "Land": "Land", "Daten": "Data", "Quellenvermerk": "Credit", "Lizenz": "Licence",
  "Die Karte zeigt amtliche offene Geodaten der Länder. Eigentümerdaten sind nicht Teil dieser Daten und werden auf der Karte nicht angezeigt. Bayern stellt Flurstücke nicht als offene Daten bereit. Bodenrichtwerte sind nur für Länder enthalten, die sie offen veröffentlichen.":
    "The map shows official open geodata of the German Länder. Owner data is not part of this data and is not shown on the map. Bavaria does not publish parcels as open data. Land values are included only for Länder that publish them openly. Source names and credits below are given as their publishers require.",
  "Impressum": "Legal notice", "Datenschutz": "Privacy",
};

/** [regex source, replacement] for texts with numbers or names inside. */
export const EN_PATTERNS: [string, string][] = [
  ["^(\\d[\\d.,]*) Treffer$", "$1 results"],
  ["^(\\d[\\d.,]*) Flurstücke$", "$1 parcels"],
  ["^(\\d[\\d.,]*) Flurstücke · (.*)$", "$1 parcels · $2"],
  ["^Tageslimit für die Textsuche erreicht \\((\\d+)\\)\\. Die Filter der Karte funktionieren weiter\\.$", "Daily limit for text search reached ($1). The map filters keep working."],
  ["^Tageslimit ohne Anmeldung erreicht \\((\\d+)\\)\\. Mit kostenlosem Konto sind mehr Suchen möglich\\.$", "Daily limit without sign-in reached ($1). A free account allows more searches."],
  ["^Bitte kürzer fassen \\(höchstens (\\d+) Zeichen\\)\\.$", "Please keep it shorter (at most $1 characters)."],
  ["^Höchstens (\\d+) gemerkte Flurstücke\\.$", "At most $1 saved parcels."],
  ["^Höchstens (\\d+) gespeicherte Suchen\\.$", "At most $1 saved searches."],
  ["^Höchstens (\\d+) gespeicherte Filter\\.$", "At most $1 saved filters."],
  ["^Nicht berücksichtigt: (.*)$", "Not taken into account: $1"],
  ["^Ihr (jährliche|monatliche)s Abo „(.*)“ ist abgeschlossen\\.$", "Your $1 subscription “$2” is complete."],
  ["^Erstellt am (.*)$", "Created on $1"],
  ["^ca\\. ([\\d.,]+) (\\S+) pro Monat$", "approx. $1 $2 per month"],
  ["^ an (.*)$", " to $1"],
  ["^Kreisfreie Stadt (.*)$", "$1 (independent city)"],
  ["^Sie haben (\\d+) Flurstücke angesehen\\. Mit einem kostenlosen Konto öffnen Sie beliebig viele Flurstücke, merken sich Flurstücke und Suchen und haben 30 Suchen in Worten pro Tag\\.$",
    "You have viewed $1 parcels. With a free account you can open as many parcels as you like, save parcels and searches and get 30 searches in words per day."],
  ["^Sie haben (\\d+) Flurstücke kostenlos angesehen\\. Mit 1Sense Pro öffnen Sie beliebig viele Flurstücke und erhalten Early Access zu Eigentümerketten\\.$",
    "You have viewed $1 parcels for free. With 1Sense Pro you can open as many parcels as you like and get Early Access to ownership chains."],
  ["^Weitere Flurstücke öffnen Sie mit 1Sense Pro \\(ohne Abo (\\d+) insgesamt\\)\\.$", "Open more parcels with 1Sense Pro (without a subscription $1 in total)."],
  ["^Alle Flurstücke öffnen \\(ohne Abo (\\d+) insgesamt\\)$", "Open all parcels (without a subscription $1 in total)"],
  ["^Mit einem kostenlosen Konto öffnen Sie weitere Flurstücke \\(ohne Konto (\\d+) pro Tag\\)\\.$", "A free account lets you open more parcels (without an account $1 per day)."],
  ["^PLZ (\\d{5})(.*)$", "Postcode $1$2"],
  ["^Umkreis (.*)$", "Radius $1"],
];

/** In-text rules for composed texts (result summaries and similar). */
export const EN_RULES: [string, string][] = [
  ["(^|· )ab (?=\\d)", "$1from "],
  ["(^|· )bis (?=\\d)", "$1up to "],
  ["zusammenhängend ab ", "contiguous from "],
  ["€/m² BRW", "€/m² land value"],
  ["Mio\\. € Bodenwert", "m € land value"],
  ["m² Geschossfläche", "m² floor area"],
  [" km zum Umspannwerk", " km to a substation"],
  ["(^|· )ohne ", "$1without "],
  ["(^|· )Planung: ", "$1Zoning: "],
];

/** Phrases replaced inside longer composed texts (whole words only). */
const EN_FRAGMENTS: Record<string, string> = {
  "pro Jahr": "per year", "pro Monat": "per month", "zzgl. USt.": "plus VAT", "spart": "saves", "im Jahr": "a year",
  "Jährlich": "Yearly", "Monatlich": "Monthly", "jährliche": "yearly", "monatliche": "monthly", "ca.": "approx.",
  "Geschossfläche": "floor area", "keine": "none", "km entfernt": "km away", "nächste Adresse (ca.": "nearest address (approx.",
  "Foto blickt Richtung": "Photo faces the", "Foto": "Photo", "es blickt nicht zum": "it does not face the",
  "Kamera nach": "camera facing", "liegt im": "lies to the", "Blickrichtung unbekannt": "direction unknown",
  "360°-Foto, ziehen zum Umsehen; Blick zum": "360° photo, drag to look around; view towards the",
  "aufgenommen": "taken", "Quelle:": "Source:", "Straßenansicht · Blick zum": "Street view · view towards the",
  "Straßenbild nahe dem": "Street image near the", "360°-Straßenbild, Blick zum": "360° street image, view towards the",
  "vom Gebäude": "from the building", "vom Flurstücksmittelpunkt": "from the parcel centre",
  "Gebäude": "building", "Flurstück": "parcel", "nach": "to the",
  "Keine offenen Straßenbilder im Umkreis von 80 m": "No open street images within 80 m", "geprüft:": "checked:",
  "% der Fläche": "% of the area", "nicht betroffen": "not affected", "Umspannwerk ≥": "Substation ≥", "Umspannwerk": "Substation",
  "Flurstücke gleicher Nutzung": "parcels of the same use", "Flurstücke": "parcels", "Suche": "search", "Treffer": "results",
  "Höhe": "height", "Geschosse": "storeys", "Grundfläche": "footprint", "Stand": "as of",
  "Hinweise zur Suche:": "Notes on the search:", "Bodenwert geschätzt": "Estimated land value", "Fläche": "Area", "Gemeinde": "Municipality",
  "Kreisgröße = Leistung": "circle size = capacity", "in Betrieb": "in operation", "Leistung": "Capacity", "Inbetriebnahme": "Commissioned",
  "Kerngebiet": "Core zone", "Gewerbegebiet": "Commercial zone", "Industriegebiet": "Industrial zone", "Mischgebiet": "Mixed zone",
  "Allgemeines Wohngebiet": "General residential zone", "Reines Wohngebiet": "Pure residential zone", "Sondergebiet": "Special zone",
  "Spannung": "Voltage", "Leitung": "Line", "Kraftwerk": "Power plant",
  "(aus angeschlossenen Leitungen abgeleitet)": "(derived from connected lines)", "(brutto)": "(gross)",
  "Einheiten, zusammen": "units, together", "Stichtag": "reference date", "Kartenhintergrund": "Map background",
  "Alle Quellen:": "All sources:",
};

/** The <head> script: language choice, t(), live translation of the page. */
export function i18nHead(): string {
  const data = JSON.stringify({ en: EN, pat: EN_PATTERNS, frag: EN_FRAGMENTS, rules: EN_RULES }).replace(/</g, "\\u003c");
  return `<script>
(function () {
  var L = "de";
  try {
    var q = new URL(location.href).searchParams.get("lang");
    if (q === "en" || q === "de") { localStorage.setItem("1s_lang", q); L = q; }
    else {
      var s = localStorage.getItem("1s_lang");
      if (s === "en" || s === "de") L = s;
      else L = /^de\\b/i.test((navigator.languages && navigator.languages[0]) || navigator.language || "") ? "de" : "en";
    }
  } catch (e) {
    L = /^de\\b/i.test(navigator.language || "") ? "de" : "en";
  }
  window.LANG = L;
  window.LOC = L === "en" ? "en-GB" : "de-DE";
  window.setLang = function (l) {
    try { localStorage.setItem("1s_lang", l); } catch (e) { /* private mode */ }
    var u = new URL(location.href); u.searchParams.delete("lang");
    history.replaceState(null, "", u.toString()); location.reload();
  };
  document.documentElement.lang = L;
  if (L !== "en") { window.t = function (s) { return s; }; return; }
  var D = ${data};
  var PAT = D.pat.map(function (p) { return [new RegExp(p[0], "u"), p[1]]; });
  var RULES = D.rules.map(function (p) { return [new RegExp(p[0], "gu"), p[1]]; });
  var has = function (k) { return Object.prototype.hasOwnProperty.call(D.en, k); };
  var fk = Object.keys(D.frag).concat(Object.keys(D.en).filter(function (k) { return k.length >= 12 && k.indexOf(" ") > 0; }));
  fk.sort(function (a, b) { return b.length - a.length; });
  var esc = function (s) { return s.replace(/[.*+?^$(){}|[\\]\\\\]/g, "\\\\$&"); };
  var W = "A-Za-zÄÖÜäöüß";
  var FRAG = fk.length ? new RegExp("(?<![" + W + "])(" + fk.map(esc).join("|") + ")(?![" + W + "])", "gu") : null;
  var missing = window.__trMissing = [];
  function core(s) {
    if (has(s)) return D.en[s];
    // "A · B · C" (summaries, labels): each part on its own; "X/Y" lists when every part is known.
    if (s.indexOf(" · ") > 0) return s.split(" · ").map(core).join(" · ");
    for (var i = 0; i < PAT.length; i++) if (PAT[i][0].test(s)) return s.replace(PAT[i][0], PAT[i][1]);
    if (s.indexOf("/") > 0 && s.indexOf(" ") < 0) {
      var sl = s.split("/");
      if (sl.every(has)) return sl.map(function (x) { return D.en[x]; }).join("/");
    }
    for (var r = 0; r < RULES.length; r++) s = s.replace(RULES[r][0], RULES[r][1]);
    if (has(s)) return D.en[s];
    if (!FRAG) return s;
    var out = s.replace(FRAG, function (m) { return Object.prototype.hasOwnProperty.call(D.frag, m) ? D.frag[m] : D.en[m]; });
    if (out === s && /[äöüßÄÖÜ]/.test(s) && missing.length < 300 && missing.indexOf(s) < 0) missing.push(s);
    return out;
  }
  function t(s) {
    if (typeof s !== "string" || !s) return s;
    var m = /^(\\s*)([\\s\\S]*?)(\\s*)$/.exec(s);
    var core2 = m[2].replace(/\\s+/g, " ");
    if (!Object.prototype.hasOwnProperty.call(D.en, core2) && !/[A-Za-zÄÖÜäöüß]/.test(core2)) return s;
    var r = core(core2);
    return r === core2 ? s : m[1] + r + m[3];
  }
  window.t = t;
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1, CODE: 1 };
  var ATTRS = ["title", "placeholder", "aria-label", "alt"];
  function skip(el) {
    for (var e = el; e && e.nodeType === 1; e = e.parentElement) {
      if (SKIP[e.tagName] || e.getAttribute("translate") === "no") return true;
      if (typeof e.className === "string" && /(^|\\s)cl-/.test(e.className)) return true;
    }
    return false;
  }
  function doText(n) {
    if (!n.parentElement || skip(n.parentElement)) return;
    var v = n.nodeValue, r = t(v);
    if (r !== v) n.nodeValue = r;
  }
  function doEl(el) {
    if (skip(el)) return;
    for (var i = 0; i < ATTRS.length; i++) {
      var a = el.getAttribute && el.getAttribute(ATTRS[i]);
      if (a) { var r = t(a); if (r !== a) el.setAttribute(ATTRS[i], r); }
    }
  }
  function walk(root) {
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 || SKIP[root.tagName]) return;
    doEl(root);
    var tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (var n = tw.nextNode(); n; n = tw.nextNode()) { if (n.nodeType === 3) doText(n); else doEl(n); }
  }
  new MutationObserver(function (list) {
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (m.type === "childList") { for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]); }
      else if (m.type === "characterData") doText(m.target);
      else if (m.type === "attributes") doEl(m.target);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  var tt = document.title; if (tt) document.title = t(tt);
})();
</script>`;
}
