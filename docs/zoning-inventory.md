# Zoning (Bauleitplan / XPlanung) — per-Land inventory

Live-verified 2026-11-29 (curl against every endpoint; counts from
`resultType=hits` / `numberMatched` / ArcGIS `returnCountOnly` that day).
This is the source register for Layers 1+2 of the zoning strategy:

- **Layer 1 "content"**: vectorized XPlanung Festsetzungen (Art der baulichen
  Nutzung, GRZ, GFZ per Baugebiets-Teilfläche) → `bplan_zones`.
- **Layer 2 "boundary"**: every obtainable plan's Geltungsbereich with name,
  status and document link → `bplan_plans`.

Scripts: `scripts/ingest/download_bplan.py` + `ingest_bplan.py`.
Hard rule everywhere: missing content is stated as missing, never guessed.

## Summary

| Land | Vector source | Depth | License | Plans (live count) |
|---|---|---|---|---|
| 01 SH | XPlanSynWFS sh.xplanungsplattform.de | **Festsetzungen** (vectorized plans only) | dl-de/by-2.0 (© GDI-SH / Gemeinden) | 791 BP (3,915 Teilflächen) |
| 02 HH | XPlanSynWFS hh.xplan.diplanung.de (+ OGC API api.hamburg.de) | **Festsetzungen** for ~69% of plans (rest boundary + scan) | dl-de/by-2.0 (FHH, BSW) | 3,049 BP (23,162 Teilflächen) |
| 03 NI | none statewide | — (per-Kommune services only; FNP via PlanDigital, dl-de/zero-2.0) | — | — |
| 04 HB | XPlanSynWFS hb.xplanungsplattform.de | mixed: mostly boundaries + scans, 412 Teilflächen vectorized | CC-BY (Stadtgemeinde Bremen) | 1,491 BP |
| 05 NRW | OGC API ogc-api.nrw.de/inspire-lu-bplan + nightly GeoPackage | boundaries + per-plan PDF links | dl-de/by-2.0 (NOT zero — verified in the API's license link) | 74,966 (69,431 BP) |
| 06 HE | none statewide | per-Kreis/Kommune only (e.g. Hochtaunuskreis XPlanGML 6.0 umringe, dl-de/by-2.0; LK Fulda cc-zero; some services non-commercial) | mixed | — |
| 07 RP | WFS geoportal.rlp.de "Metadaten Bebauungspläne RP" | metadata umringe + deterministic scan URLs (komserv4gdi…plan.pdf) | dl-de/by-2.0 | 14,950 |
| 08 BW | WFS "XPlanung BPL landesweit", Geoportal Raumordnung BW | boundaries only (BP_Plan/BP_Bereich; no links in data) — partial coverage | dl-de/by-2.0 ("© Daten aus dem Geoportal Raumordnung Baden-Württemberg") | 31,554 (of ~91.7k known plan areas) |
| 09 BY | statewide WMS only (Umringe + DiPlan mirror) | GetFeatureInfo has rich attrs + scan links, but license forbids derived data | **CC BY-ND 4.0** (no derivatives) / DiPlanPortal API unlicensed → **not loaded** | 44,826 in DiPlanPortal (43,573 fixed) |
| 10 SL | per-Gemeinde INSPIRE PLU WFS (state-hosted) + statewide raster WMS | outlines + docs | **unclear** ("Viewing kostenfrei", Urheberrecht retained; no dl-de) → not loaded | ~35 Gemeinde services |
| 11 BE | WFS gdi.berlin.de/services/wfs/bplan | boundaries + per-plan scan PDF (`scan_www`) | dl-de/zero-2.0 | 2,852 festgesetzt + 1,196 im Verfahren + 72 außer Kraft |
| 12 BB | WFS plis-bb.de (GL Berlin-Brandenburg) | boundaries, coarse Hauptnutzung, **no links** | dl-de/by-2.0 | 7,903 (incl. Berlin rows, filtered out at ingest) |
| 13 MV | WFS geodaten-mv.de/dienste/bauleitplan_wfs | boundaries + Bauportal-MV link per plan | dl-de/by-2.0 | 11,104 BP + 160 SO |
| 14 SN | RAPIS ArcGIS REST (rapis.ipm-gis.de) | boundaries + coarse Nutzungsart layer (no GRZ/GFZ, no links) | dl-de/by-2.0 ("RAPIS Sachsen") | 7,298 in Kraft |
| 15 ST | XPlanSynWFS xplan2.geodatenportal.sachsen-anhalt.de | **Festsetzungen** (mix of fully and teilvektoriell) | dl-de/zero-2.0 | 5,702 BP (23,522 Teilflächen) |
| 16 TH | Bulk XPlanGML 6.1 geoproxy.geoportal-th.de (+ WFS komm_bp) | boundaries + PDF **and georeferenced raster ZIP** per plan | CC BY 4.0 (© GDI-Th) | 6,392 BP + 321 FNP |

**Layer 1 (content) Länder: HH, SH, ST, and partially HB** — the only Länder
publishing BP_BaugebietsTeilFlaeche with allg-/besondereArtDerBaulNutzung,
GRZ/GFZ openly, all via the lat/lon xPlanBox ("XPlanSynWFS", GML 3.2,
EPSG:25832, `startIndex/count` paging, `resolvedepth=*` inlines referenced
objects). Everything else is Layer 2.

## As ingested (2026-11-30)

D1 `onesense-zoning` (binding `DB_ZONING`, 99 MB — ~1% of the 10 GB cap),
R2 `geo/bplan/<land>/…` (plan + zone geometries), tileset
`tiles/bplan_v1.pmtiles` (z8–14, ~84 MB, layer `bplan`: `id`, `name`,
`t` plan type, `lv` content|boundary).

| Land | Plans | with Festsetzungen | Zones | with document link |
|---|---|---|---|---|
| 01 SH | 791 | 676 | 3,915 | 649 |
| 02 HH | 3,049 | 2,111 | 23,161 | 3,049 |
| 04 HB | 1,491 | 56 | 410 | 1,477 |
| 05 NRW | 74,965 | — | — | 74,888 |
| 07 RP | 14,673 | — | — | 14,673 (ISO metadata page → scan) |
| 08 BW | 31,552 | — | — | 0 (none in source) |
| 11 BE | 4,120 | — | — | 2,845 |
| 12 BB | 6,911 | — | — | 0 (none in source) |
| 13 MV | 7,135 | — | — | 7,135 |
| 14 SN | 7,298 | — | — | 0 (none in source) |
| 15 ST | 5,702 | 5,117 | 23,521 | 5,675 |
| 16 TH | 5,458 | — | — | 5,458 |
| **Total** | **163,145** | **7,960** | **51,007** | |

Fill rates on zones: Art der Nutzung ~99% (ST/SH/HB), ~70% (HH);
GRZ 82–90% (ST/SH/HB), ~33% (HH — legacy plans set Z/GFZ instead);
GFZ 43–50%. Absent values are NULL, never estimated.

Ingest rules worth knowing:
- A Baugebiets-Teilfläche is kept unless its `rechtscharakter` is explicitly
  non-binding (Hinweis, NachrichtlicheUebernahme, Vermerk, Kennzeichnung,
  Darstellung). XPlanung 4.x writes "Festsetzung BPlan" and legacy plans
  "Unbekannt" — an earlier exact-match filter silently dropped 8,300 zones.
- Links are only ever taken from the source (XPlanSyn `externeReferenz`,
  preferring the Rechtsplan; Hamburg's own `bplaene.planrecht`); URL fields
  with free text ("Nicht vorhanden", "0") are dropped; the Worker passes
  only absolute http(s) URLs (`safeLink`).
- RP's `responsible_party_*` (contact names/e-mails) are never stored.
- `inside_bplan` excludes Flächennutzungspläne; it is a derived signal, not
  a §34/§35 determination.

## Gap Länder: Niedersachsen, Hessen, Saarland, Bayern (2026-11-30)

Benjamin's decision (2026-11-30): the product is not going live and the
licenses for these sources are treated as obtained, so all four are loaded
and served like every other Land. An interim per-plan `license_status` tag
(migration 0002) was dropped again in 0003; no row, answer or panel carries
a license tag. The upstream terms of each source stay recorded in the
per-Land sections below.

| Land | Source | Plans | Names | Links |
|---|---|---|---|---|
| 03 NI | Minonexus GeoPackage (compiles ~100 municipal/Kreis sources) + Hannover (see below) | 53,594 + Hannover | masked at source → NULL | none |
| 06 HE | Minonexus GeoPackage (~160 sources) | 26,354 | masked → NULL | none |
| 10 SL | LVGL per-Gemeinde INSPIRE PLU WFS (35 services) | 3,025 | yes (officialTitle) | none |
| 09 BY | DiPlanPortal API + Minonexus for plans it lacks | see below | DiPlan: yes; Minonexus: NULL | plan PDF, else DiPlan portal page |

- Hannover (Landeshauptstadt, AGS 03241001) is missing from Minonexus (12
  outlines) and publishes no open dataset or WFS (opendata.hannover.de does
  not resolve; the MapGuide WFS lists no feature types). Source used, with
  Benjamin's go-ahead (2026-11-30): the city's public B-Plan viewer
  `https://www.hannover-gis.de/GIS/?thema=3` ("Bebauungspläne
  rechtsverbindlich"). Its page hands every anonymous visitor a MapGuide
  session id (no login/token/key); `download_bplan.py --land 03` reads
  `Library://Hannover/GIS/Data/BPLANUEBERSICHT_SDF.FeatureSource`
  (class `Schema1:BPlanUebersicht`, EPSG:25832; 2,131 features = 1,949
  Teilflächen + 182 label points) and one detail fragment per plan number
  (`/GIS/bplan/bpdetails.action?bebauungsplannr=<nr>`, 1,258 numbers) for
  Arbeitstitel, Status and PDF file name. One plan row per `BPlanUID`
  (`<nr>X<Änderung>`, Teilflächen unioned): 1,769 plans. Link:
  `/GIS/bplan/download.action?filename=<nr><römische Änderung>.pdf&filetype=pdf`
  (public, no session). Minonexus outlines overlapping a Hannover plan
  (IoU ≥ 0.6) are dropped. Plans in procedure (`?thema=25`) are not loaded.
  No license is stated by the viewer.
- Region Hannover, named plans (2026-11-30), replacing their Minonexus
  outlines where they overlap (IoU ≥ 0.6):
  - Langenhagen: INSPIRE PLU WFS
    `https://inspire.govconnect.de/ows/services/org.52.b60f142d-fffa-4f86-9270-9e83e35ee1f5_wfs`
    (`plu:SpatialPlan` 375 + `plu:OfficialDocumentation` 1,125 for the
    Planzeichnung PDF), CC BY 4.0, EPSG:4258.
  - Garbsen: ArcGIS Online FeatureServer
    `services-eu1.arcgis.com/ulZomc3gbSlfR0Li/arcgis/rest/services/BPlan_Sicht/FeatureServer/0`
    (652; `Urkunde` PDF, backslashes normalized). One Inkrafttreten date in
    the future ('2072-…') is a source typo → stichtag NULL, never repaired.
  - Lehrte: ArcGIS MapServer
    `hosting.ipsyscon.de/arcgis/rest/services/Lehrte/lehrte_bauleitplanung/MapServer/2`
    (300). URKUNDE is blank and URL is only the town homepage → no link.
  - Pattensen: XPlanGML WFS
    `https://inspire.govconnect.de/ows/services/org.111.1986d73c-9827-4862-a7a4-042249205530_wfs`
    (`xplan:BP_Plan` 150, dl-de/zero-2.0; link = Urkunde/Rechtsplan PDF from
    `referenzURL`; rechtsstand code → text). Only 6 BaugebietsTeilFlächen
    exist there, so its content is not loaded.
  - Hemmingen: XPlanGML WFS `org.82.fcad1e8b-…_wfs` — holds exactly 1 plan
    (Nr. 70, dl-de/zero-2.0); the INSPIRE PLU variant has the same one. No
    other Hemmingen service is catalogued (GDI-DE, 2026-11-30); the town's
    other plans are not openly available, and Minonexus has none either.
  - Neustadt a. Rbge.: ArcGIS MapServer
    `geoportal.hannit.de/arcgis/rest/services/Neustadt/Neustadt_BPlan_Uebersicht/MapServer`
    layers 3 (399) + 1 (3, plans 167/312): number, name, Zusatz (Änderung),
    date — no document links.
  - Only plan fields are requested (`outFields`); the services also hold
    case-worker names, phones and e-mails, which are never fetched.
  - NOLIS map REST (`<host>/rest/search/features?category=16cd8961-b465-4d41-b7eb-bbf5edbf9d05`,
    the NOLIS-wide "Bebauungspläne" category; one GET, GeoJSON WGS84 in
    `geo`; plan PDF in `attachments.files` / `properties.bplan.documents.scope`;
    status from `categories`): Wedemark (maps-wedemark.nolis-manager.de, 181),
    Wunstorf (navigator.wunstorf.de, 262), Gehrden (navigator.gehrden.de, 291),
    Springe (geoportal.springe.de, 200), Sehnde (stadtplan.sehnde.de, 275),
    Ronnenberg (maps-ronnenberg.nolis-manager.de, 178 → 173 after dropping a
    `nolis_test` record and 4 records coded for Hannover). Only plan fields
    are written to disk. No license stated.
  - Older NOLIS "Navigator" (anonymous cookie session → search form POST →
    `/features/vectors/`, EPSG:25832; one `object-bplan` call per plan for
    Nummer/Status/plan page): Barsinghausen (345, dl-zero-de/2.0 per its
    GDI-DE record), Burgdorf (194; http only — its TLS cert does not match).
    Link = the town's plan page (PDFs one hop away).
  - ipsyscon Planauskunft (ArcGIS MapServer layer 1): Uetze (208; URKUNDE is
    relative → `https://hosting.ipsyscon.de/dokumente_uetze/` + path),
    Wennigsen (198; URKUNDE absolute on wennigsen.de). INKRAFT
    -2209161600000 (= 1900-01-01) means empty.
  - Burgwedel: ArcGIS MapServer `burgwedel-service.de/arcgis/rest/services/Flaechen/B_Plan_Uebersicht/MapServer/0`
    (364, PlanURL PDF). `Ansprechpartner` (person names) is not requested.
  - Seelze: MapServer WFS `https://geodata.o-sp.de/service/seelze.cgi`
    (`ms:bebauungsplaene` 312, dl-de/by-2.0 per o-sp.de/seelze/opendata);
    link = the o-sp.de plan page (PDFs listed there).
  - Laatzen: no WFS; the plan search on laatzen.de
    (`/de/mod/4,91,1191/ajax/1/objectList/`) gives 235 named plans, one
    request per plan for the MultiPolygon (EPSG:25832). No document links
    stored (PDFs only via the WMS GetGCMedia per FID). Copyright Stadt Laatzen.
  - Isernhagen: not loaded — its viewer (Softplan Ingrada on iwebgis.net)
    fetches a bearer token before any API call; no anonymous service exists.
    Minonexus has 1 outline there.
- Hildesheim (03254021): INSPIRE PLU WFS
  `https://services.gdi.stadt-hildesheim.de/ows/services/org.2.75925358-79cc-4fa7-81de-bc9f0adcda9f_wfs`
  (`plu:SpatialPlan` 562 + `plu:OfficialDocumentation` 1,680, GeoJSON,
  dl-de/by-2.0 "Stadt Hildesheim (Jahr)"). Link = the "Rechtsverbindlich"
  PDF via `officialDocument` → `planDocument/DocumentCitation/link`.
- Braunschweig (03101000): FRISBI "Bebauungsplanauskunft" ArcGIS MapServer
  `https://geoportal.braunschweig.de/arcgis/rest/services/BPlanKat_Net_WMS/MapServer`
  layer 0 (1,376 records, 1,206 plan codes; valid plans only, PLANART 2 =
  örtliche Bauvorschrift). `/query` returns null geometry, so polygons come
  from `/find` (searchText 0–9, contains, dedup by OBJECTID → all 1,376).
  One row per record (each is its own plan document, e.g. HA87 + b/c/d).
  Name = plan code only (no titles in the source); no dates. PDF =
  `https://geoportal.braunschweig.de/GIS_Docs/BPlankataster/` + DOKUMENT9.
  No license stated.
- Göttingen (03159016): INSPIRE PLU layer
  `https://geoportal.goettingen.de/arcgis/rest/services/Inspire/Inspire_Internet/MapServer/0`
  (640: 620 B-Pläne rechtskräftig, 15 in Aufstellung, 5 other Satzungen
  stored as plan_type SO so they never set `inside_bplan`), dl-de/by-2.0.
  officialTitle, validFrom, STAND, planDocument (PDF URL).
- Wolfsburg (03103000): INSPIRE download WFS
  `https://gdiservices.stadt.wolfsburg.de/geoserver/inspire_bebauungsplanuebersicht/wfs`
  (469, rechtskräftig only), dl-de/by-2.0. Fetched in native EPSG:25832 —
  the server rounds reprojected EPSG:4326 output to 2 decimals. No plan
  numbers; a record's one amendment shares its outline and is named in the
  plan name. Contact fields (ansprechpartner/telefon/email) are dropped at
  download. PDF URLs contain raw spaces/umlauts → percent-encoded.
- Osnabrück (03404000): ArcGIS MapServer
  `https://geo.osnabrueck.de/arcgis/rest/services/bplan/MapServer` layer 3
  (503 rechtskräftig) + layer 5 (50 im Verfahren), dl-de/by-2.0 "Stadt
  Osnabrück, Fachdienst Geodaten". Only 17 of 503 carry `Bezeichnung`; the
  rest of the names and the Inkrafttreten date come from the viewer's info
  popup (`POST /bplan/php/bplan_info2020.php ObjID=<OBJECTID_1>`) — only
  those two values are kept; the popup's staff names/phones are discarded.
  PDF = `https://geo.osnabrueck.de/bplan_PDF/` + PDF_Datei. Investor_*
  and staff fields are never requested.
- Oldenburg (03403000): ArcGIS Enterprise MapServer (public portal item)
  `https://gis4ol.oldenburg.de/portal/sharing/servers/b0a09ae4c16f48e09d380fb5208427b3/rest/services/FD400/FD400_Bebauungsplanauskunft/MapServer`
  layers 12 (rechtsverbindlich, 667) + 7 (in Aufstellung, 217); the layer
  is the status. PDFs are feature attachments (`queryAttachments`), link =
  the "Planzeichnung" attachment. Older open-data copy on ArcGIS Online is
  dl-zero-de/2.0. `Sachbearbeiter` is never requested. Not loaded: layers
  for aufgehoben / unwirksam / überplant plans. 131 of the 217 plans in
  Aufstellung have no geometry in the source and are skipped.
- Celle (03351006): GovConnect WFS
  `https://inspire.govconnect.de/ows/services/org.45.948920b7-73af-44bd-a804-b87d3de265f1_wfs`
  (`ogr:kdo_planung`, 362, all rechtsverbindlich, amendments separate),
  dl-zero-de/2.0. Its GeoJSON output is truncated and multi-feature GML
  repeats one geometry id, so `OUTPUTFORMAT=text/csv` (WKT per row,
  EPSG:25832) is used. `fid` is not unique → id = number + Fassung + fid.
  Sachbearbeiter/Telefon/EMail are dropped at download. Link = Urkunde PDF.
- Salzgitter (03102000): ArcGIS Online FeatureServer
  `https://services7.arcgis.com/trmg2NhJbLzZxYMC/arcgis/rest/services/BPlan_Bereiche/FeatureServer/0`
  (664, rechtskräftig; behind the SZMaps viewer). Link = Pfad_Plan PDF.
  No license stated.
- Goslar (03153017): ArcGIS Online FeatureServer
  `https://services3.arcgis.com/X0EQlGp2g40JN62M/arcgis/rest/services/Bebauungsplanübersicht/FeatureServer/0`
  (490 rechtskräftig, 2 without geometry). Link = `Bebauungsplan` PDF on
  goslar.de (its WAF answers 403 to non-browser clients). Contact fields
  (Auskunft_erteilt, Telefon, E_Mail) never requested. No license stated.
- Wolfenbüttel (03158037): city ArcGIS
  `https://gis.wolfenbuettel.de/arcgis/rest/services/themenkarten/Planauskunft/MapServer/1`
  (320: 311 rechtskräftig, 9 in Aufstellung; NUMMER, PLANNAME, FASSUNG,
  STAND, INKRAFT). The city's own document links point to an internal host;
  public PDFs are on the Landkreis server
  (`https://geoportal.lkwf.de/Dokumente/wf_bplaene/<PLANDATEI>`) and are
  linked only when the Landkreis layer
  (`geoportal.lkwf.de/arcgis/rest/services/fachdaten/FB60_extern/MapServer/1`)
  lists that file (292 of 320).
- Hameln (03252006): QGIS Server, WMS only
  (`https://buergergis.hameln.de/wms/Buergergis_Bebauungsplanauskunft`).
  GetFeatureInfo with the QGIS `FILTER` extension, `WITH_GEOMETRY=true`
  and no I/J returns a whole layer in one call (with I/J the filter is
  ignored): B-Pläne 352 + Änderungen 206, EPSG:25832. Its certificate
  chain lacks the intermediate, so the download uses the system curl
  (verification stays on). No document links in the B-Plan layers. Not
  in the Landkreis Hameln-Pyrmont services.
- Cuxhaven (03352011): ArcGIS Online FeatureServer
  `https://services-eu1.arcgis.com/99shdGMh2vZUfG4R/arcgis/rest/services/b_plaene/FeatureServer/1`
  (387: 373 B-Pläne/Änderungen/VBP, plus Fluchtlinienpläne, Sanierungs-,
  Erhaltungs- and other Satzungen stored as plan_type SO). P_NR, P_NAME,
  P_ART_L (stored as status), INKRAFT (dd.mm.yyyy). PDF =
  `https://cuxgis.de/app/bplan/PDF/` + Hyperlink (the city viewer's own
  link template); `leer.pdf` placeholders dropped. No license stated.
- Stade (03359038): Landkreis Stade NOLIS navigator
  `https://navigator.landkreis-stade.de/rest/search/features` (same API as
  the Region-Hannover NOLIS towns); 386 Hansestadt Stade records (376
  rechtskräftig, 10 im Verfahren), link = plan PDF on stadt-stade.info. No
  dates.
- Buxtehude (03359010): the same navigator's 211 Buxtehude records (209
  with plan PDF on buxtehude.de) are the primary source. The Landkreis
  layer below has 248 Buxtehude records but only 13 PDF links; a Landkreis
  record is kept only where no navigator outline matches it (IoU < 0.6) →
  29 kept, 219 dropped as duplicates (amendments drawn on the original
  outline are covered by the navigator's plan record).
- Landkreis Stade member towns (Buxtehude, Apensen, Drochtersen,
  Fredenbeck, Harsefeld, Horneburg, Jork, Lühe, Nordkehdingen,
  Oldendorf-Himmelpforten): ArcGIS Online FeatureServer
  `https://services1.arcgis.com/gj4UKoDigJC9AuBF/arcgis/rest/services/Bebauungsplaene/FeatureServer/0`
  ("Bebauungsplan Bürgerportal im Landkreis"; 1,999, no Hansestadt Stade).
  TYP, Plannummer, LANGNAME, GEMEINDE_G (municipality), PDF_PlanZ on
  dokumente.landkreis-stade.de (`Dummy_*` placeholders dropped). Satzungen,
  Veränderungssperren etc. are plan_type SO. DAT_START/DAT_ZIEL are not
  stored: the source does not say which procedural date they are.
- Delmenhorst (03401000): o-sp.de plan map
  (`https://www.o-sp.de/delmenhorst/karte`), open data under dl-de/by-2.0
  per the city's open-data page. The map page embeds every plan as inline
  GeoJSON (WGS84): 568 B-Pläne (547 "Verfahren abgeschlossen", 21 "in
  Bearbeitung", status stored verbatim), nr, name, rdate (0000-00-00 =
  none). Link = the plan's o-sp.de page (`plan?pid=<id>&L1=2`), which lists
  the documents. The page's WMS/WFS is mentioned but its URL is not
  published; the inline layer is the same data.
- Nordhorn (03456015): city ArcGIS MapServer
  `https://geo.nordhorn.org/server/rest/services/web/BPL/MapServer`, layer 2
  (523 B-Pläne incl. Änderungen; PLAN_NR, PLANNAME, FASSUNG, STAND,
  INKRAFT), layers 3+4 (11 other Satzungen/Stadtumbausatzungen, plan_type
  SO). Link = Doc_Plan_1 (plan scan, mostly TIFF), else Doc_Begr_1 PDF.
  SACHBEARB/TELEFON/EMAIL and the I_* contact fields are never requested.
  Layer 5 (planned amendments, label only) not loaded. No license stated.
- Wilhelmshaven (03405000): QGIS Server, WMS only
  (`https://service.wilhelmshaven.de/maps/wms/WHV_Bebauungsplaene_public`,
  the city's QWC2 viewer). GetFeatureInfo `text/xml` (GeoJSON not offered)
  with `FILTER=geltungsbereiche:"fid" > 0` and `WITH_GEOMETRY=true` returns
  all 440 Geltungsbereiche (Urschriften + Änderungen) as WKT, EPSG:25832.
  Name decoded from `BP<nr>_<UR|nAE|nvAE>` + Bezeichnung; Rechtkraftsdatum;
  Plan-PDF = `https://service.wilhelmshaven.de` + the popup's relative
  href (399 of 440). No status field (the layer shows plans in force).
- Emden (03402000): Stadtwerke Emden MapServer
  `https://gis.stadtwerke-emden.de/services/bplan` (Geoportal Emden). WFS
  `ms:BPLAN_GRENZEN` has outlines only (352, no attributes); the WMS
  GetFeatureInfo HTML popup has plan number, Stadtteil and document links.
  Each outline is queried at an interior point; the GML answer (same order,
  with bboxes) identifies its popup card. Outlines stored twice (plan +
  amendment with one boundary) are assigned in data order when counts
  agree → all 352 matched. Link = the `_BPlan` PDF on geoportal-emden.de.
  No dates or status in the popup.
- Lingen (Ems) (03454032): ArcGIS Online FeatureServer
  `https://services-eu1.arcgis.com/mXFxBdDVD5n9z0Wr/arcgis/rest/services/Bebauungspläne_Layer/FeatureServer/0`
  (705; PLAN_NR `Lin<nr>`, PLANNAME, FASSUNG, STAND, INKRAFT). Link = the
  city's document index page (`geodaten.lingen.de/Dokumente/index.php?…`)
  from the Dokumente snippet. SACHBEARB/TELEFON/EMAIL never requested.
- Landkreis Leer (all 19 member municipalities, incl. Stadt Leer with 317
  records): ArcGIS MapServer
  `https://gis.lkleer.de/arcgis/rest/services/www_Bauleitplanung/MapServer/0`
  (2,414; no pagination, maxRecordCount 10,000, so one request).
  PLANNAME, GEMEINDE, FASSUNG, URKUNDE (scan PDF on gis.lkleer.de), PLANART:
  B/VB/V+E/BI/BQ/BE → BP; I/A/S/OBV → SO. No dates or status.
  SACHBEARB/TELEFON never requested.
- Peine (03157006): not loaded. The city publishes its plans only as PDF
  documents and overview-map PDFs on peine.de; no WMS/WFS/ArcGIS service
  was found for the city or the Landkreis, and Minonexus has no Peine
  outlines either. Digitizing the overview PDFs would be inventing
  geometry, so Peine stays empty.
- Source finder: Minonexus' `quelle` column per AGS (e.g. `adapter:nolis_bergen`,
  `land:NI_ROTENBURG_MRH`) and the Metropolregion Hamburg Masterportal's
  service list (`https://geodienste.hamburg.de/services-mrh.json`, linked
  from geoportal.metropolregion.hamburg.de/mrhportal) point to the
  original municipal/Kreis services. The MRH portal's old Mapbender entry
  uses a guest login and is not used.
- Bergen (03351004, Landkreis Celle): NOLIS navigator
  `https://navigator.stadt-bergen.de` (147, plan PDFs). The rest of
  Landkreis Celle: Wathlingen/Nienhagen/Adelheidsdorf outlines in
  Minonexus come from an unnamed source ("land:NI_WATHLINGEN"); no public
  service found for them or for the other Kreis municipalities → outlines
  only / none.
- Verden (Aller) (03361012): ipsyscon MapSolution ArcGIS
  `https://gis.verden.de/arcgis/rest/services/Bauleitplanung_public/MapServer`
  layers 1 (341 B-Pläne) + 3 (10 Satzungen/örtliche Bauvorschriften, SO).
  PDF = `https://gis.verden.de/dokumente/` + URKUNDE (the viewer's own
  hyperlink config). SACHBEARB/TELEFON/EMAIL never requested.
- Achim (03361001, Landkreis Verden): same schema,
  `https://gis.achim.de/arcgis/rest/services/Planauskunft/MapServer` layers
  1 (376), 5 (11 Satzungen), 13 (6 sonstige). Document URLs are only
  served by the viewer's per-plan API, which also returns case-worker
  contacts → not used, no links. Other Landkreis Verden municipalities:
  no source found.
- Landkreis Rotenburg (Wümme) (all 57 municipalities incl. Rotenburg
  03357039): the district's ArcGIS
  `https://gis.lk-row.de/server/rest/services/Geoportal_BPlaene_LKROW_MRH/MapServer`
  (layers 7 B-Plan 2,266, 8 Satzung 41, 9 Sonstige 24) returns attributes
  but empty geometries (REST JSON/GeoJSON and WFS alike). Outlines come
  from LGV's copy `https://geodienste.hamburg.de/MRH_WFS_Rotenburg`
  (`mrh_row_bplan`, 2,106, EPSG:25832, older snapshot); PDF link from the
  district record with the same INTERNALID (2,072 matched), else the MRH
  copy's link. planart 1000/2000/3000/6000 → BP, 4000/5000/9999/… → SO.
  ~225 newer district records have no outline anywhere public.
- Landkreis Harburg (all municipalities): ArcGIS
  `https://gis.itk-harburg.de/arcgis/rest/services/WMS/LKHarburg_Bebauungsplan/MapServer/0`
  (2,322; NAME, STADT, PLANART, RECHTSKRAFT, PLANZEICHNUNG = Kreis PDF or
  Seevetal plan page). XPlanung PLANART 9999/7000/4xxx/5000/8000 → SO.
- Landkreis Lüchow-Dannenberg: ArcGIS
  `https://arcgis.luechow-dannenberg.de/arcgis/rest/services/WMS/BauleitplanungDAN_wms/MapServer`
  layers 0 (627; 611 B-Pläne + 16 städtebauliche Verträge as SO) and 1
  (119 Satzungen, SO). Link = plan scan (JPG) else text PDF; "Dummie"
  placeholders dropped.
- Landkreis Helmstedt (Kreis municipalities, not Stadt Helmstedt):
  ipsyscon hosting `https://hosting.ipsyscon.de/arcgis/rest/services/LK_Helmstedt/LK_HE_Planauskunft/MapServer/1`
  (868). URKUNDE paths have no public base URL found → no links.
- Landkreis Lüneburg member municipalities (Adendorf, Amt Neuhaus,
  Bleckede and the Samtgemeinden Amelinghausen, Bardowick, Dahlenburg,
  Gellersen, Ilmenau, Ostheide, Scharnebeck): the district's MRH plan
  service `https://geoportal.lklg.net/wms/bauleitplanung_mrh` (MapServer;
  WFS, one layer per (Samt)Gemeinde, GML only, EPSG:25832). 1,307 records
  → 1,290 loaded: name, planart_text, gemeinde, rechtsdatum; no document
  links. Bebauungsplan/VEP/Entwurf → BP (Entwurf as status), Innen-/
  Außenbereichssatzung, örtliche Bauvorschrift, Veränderungssperre etc. →
  SO. License stated: CC BY-NC-ND 4.0 (covered by the project's
  licenses-assumed decision). The map name is not published; found as
  the `/wms/<map>` MapServer path. Hansestadt Lüneburg is not in it.
- District sweep (2026-11-30, `dl_govconnect`, `dl_ni_weser_ems`,
  `dl_ni_districts`, `dl_ni_west`; readers in `add_more_ni_districts`).
  Each source group is loaded in preference order and checked against
  everything loaded before it (IoU ≥ 0.6 → same plan → skipped), so Kreis
  and municipal services that overlap never double a plan. Order and
  result of the first run (added / duplicates skipped):
  Osterholz 1,283/0 · Hildesheim 2,143/0 · Wolfenbüttel 988/0 · Nienburg
  1,255/0 · Hameln-Pyrmont 1,281/0 · Holzminden 697/0 · Northeim 336/0 ·
  Goslar 1,061/99 · Heidekreis 1,406/0 · Aurich 1,669/0 · Grafschaft
  Kreis 730/0 · Grafschaft Gemeinden 878/763 · Meppen 623/0 · Twist 154/0 ·
  Papenburg 677/0 · GovConnect 5,450/3,728 · RIWA 5,823/1,779 · Diepholz
  405/1,917.
  - Landkreis Osterholz (whole Kreis): ArcGIS
    `https://gis.landkreis-osterholz.de/arcgis/rest/services/www/BPlanWWW/MapServer/0`
    (1,183) + `SPlanWWW/MapServer/0` (100 Satzungen); PLANMANAGER schema,
    id = PLANFASSID; link = URKUNDE or joined DOCS_Liste.Datei
    ("VorlageAufstellung.pdf" placeholders dropped). No pagination,
    maxRecordCount 2,500 → one query.
  - Landkreis Hildesheim (Kreis municipalities; Alfeld not included):
    `https://gis-services.landkreishildesheim.de/arcgis/rest/services/GeoPortal/Bauleitplanung/MapServer`
    layers 0 (1,249) + 1 Änderungen (894); RECHTSURL PDF; INTPLANART
    3/4/6/7/8 (Satzungen, Veränderungssperre, Sanierung, ÖBV) → SO.
  - Landkreis Wolfenbüttel municipalities: `geoportal.lkwf.de/…/FB60_extern/MapServer/0`
    (988); link = `https://geoportal.lkwf.de/Dokumente/doku/<Dateiname>_1<SatzungEndung>`
    (the Kreis web map's popup template). Kontaktdaten/Adresse never requested.
  - Landkreis Nienburg/Weser (all 36 municipalities):
    `https://geoportal.lk-ni.de/server/rest/services/opengov/BPlaene_sonstigePlaene/MapServer`
    layers 68 (1,163) + Satzungen 120/121/148/155; XPlanung coded fields
    decoded from the layer domains; PDF = refRechtsplan (kombox.kdo.de share).
  - Landkreis Hameln-Pyrmont (7 municipalities):
    `https://gis.hameln-pyrmont.de/arcgis/rest/services/public/Planauskunft2021/MapServer`
    layers 2 (1,218), 0 + 1 (63 Satzungen/ÖBV); PDF = I_Linkage.
  - Landkreis Holzminden (all 6): `…/Themenkarten/BPlaene_Themenkarte/MapServer/0`
    (697); PDF = `https://gis.landkreis-holzminden.de/Dokumente/B-Plan/<Kommune>/<Planname>`.
  - Stadt Northeim: ArcGIS Online `agol_bauleitplan_auskunft_gdb/FeatureServer/0`
    (336); PDF = `https://gis.northeim.de/arcgis_online/bebauungsplaene/static/dokumente/` + URKUNDE.
    Rest of LK Northeim: nothing public (Einbeck's ipsyscon folder is token-gated).
  - Landkreis Goslar (Kreis municipalities; Stadt Goslar duplicates dropped):
    `https://webgis.landkreis-goslar.de/arcgis/rest/services/Fachdaten/Bebauungsplaene/MapServer`
    layers 1 + 5; PDF = `https://webgis.landkreis-goslar.de/dokumente/` + URKUNDE.
    The host's WAF blocks `is not null` in WHERE clauses.
  - Heidekreis (all 11 (Samt)Gemeinden): `https://egov3.heidekreis.de/arcgis/rest/services/Geoportal/BPL_Geoportal/MapServer/0`
    (1,406; no resultOffset paging → objectIds chunks). URL = Kreis PDF;
    some return 404 upstream (kept as published). The MRH-listed
    `www2.heidekreis.de` WMS is internal-only.
  - Landkreis Aurich (all 15): `https://gis.landkreis-aurich.de/server/rest/services/Planung/Bauleitplanung/MapServer/1`
    (1,669): number + type + status only — names are "Bebauungsplan Nr. X".
  - Grafschaft Bentheim: Kreis layer `https://geo.grafschaft.de/arcgis/rest/services/REG_Geltungsbereiche/FeatureServer/0`
    (730: Bad Bentheim, Neuenhaus, Wietmarschen) + 21 per-Gemeinde
    MapServers `REG_Bebauungsplaene_<code>` (two misspelled upstream:
    `REG_Bebaungsplaene_GD`, `REG_Bebauunsplaene_EN`). URKUNDE paths have
    no public base → link = the municipal B-Plan page (Kreis layer) or none.
    Schüttorf, Uelsen, Emlichheim core towns: no layer.
  - Meppen: `https://geoportal.meppen.de/arcgis/rest/services/Portal/PORTAL_Bebauungsplaene/MapServer/0`
    (623); RechstkraftStatus decoded (7 aufgehoben, Satzungen → SO).
  - Twist: `https://hosting.ipsyscon.de/arcgis/rest/services/Twist/twist_bauleitplanung/MapServer`
    1 + 5; PDF prefix `https://hosting.ipsyscon.de/dokumente_twist/`.
  - Papenburg: MapServer WFS `https://geoportal.papenburg.de/services/wfs/bplan`
    (`ms:BPlan` 341, `ms:Aenderungen` 322, `ms:Aufstellung` 14; GML, the
    GeoJSON output arrives zipped); link = plan ZIP; dl-de/zero-2.0.
  - GovConnect (KDO hale»connect, dl-de/zero-2.0): all municipal series
    from the public CSW `https://inspire.govconnect.de/csw`
    (`dc:type = 'series'`), 64 B-Plan/Satzungen collections; per
    collection KDO 'originär' (`ogr:kdo_planung`, CSV — WKT in lat,lon;
    Sachbearbeiter/Telefon/EMail columns dropped at download) >
    `xplan:BP_Plan` (GeoJSON, Urkunde via externeReferenz) >
    `plu:SpatialPlan`. Adds e.g. Ammerland (Apen, Bad Zwischenahn,
    Edewecht), LK Oldenburg (Wardenburg, Hatten, Großenkneten, Hude,
    Dötlingen, Wildeshausen, SG Harpstedt, Ganderkesee), Varel,
    Lemwerder, LK Diepholz towns, Helmstedt Samtgemeinden.
  - RIWA GeoServer (vianovis): `https://wms1.riwagis.de/geoserver/niedersachsen_bl/ows`
    `niedersachsen_bl:niedersachsen_bl_bp_vianovis` (7,602; Cloppenburg,
    Vechta, Ammerland incl. Rastede/Westerstede/Wiefelstede, Friesland,
    LK Oldenburg, 254xxx). Only Bezeichnung/Gemeinde/Datum/status and the
    document links are extracted from the popup HTML; the vianovis
    viewer's own data API ("Access denied") is not used.
  - Landkreis Diepholz Kreis layer `https://geo.diepholz.de/arcgis/rest/services/Download/Planauskunft_Download_AGO/MapServer`
    1 + 4 (2,322) — loaded last; fills what GovConnect lacks; no links.
  - Still nothing public: Wittmund, most of Wesermarsch, Friesland except
    Varel/RIWA towns, Schaumburg except Obernkirchen/SG Niedernwöhren/SG
    Sachsenhagen (NOLIS `navigator.sachsenhagen.de`, loaded), LK Göttingen
    (TerraWeb guest login only), rest of LK Northeim, Emsland except
    Meppen/Papenburg/Twist/Lingen (Lathen token-gated), LK Osnabrück
    (promegis portals expose only per-plan raster WMS + bbox CSW, polygon
    API behind login), Peine, Gifhorn, Uelzen, rest of Celle and Verden,
    Hansestadt Lüneburg, Stadt Helmstedt, Alfeld, Schüttorf/Uelsen/Emlichheim.
  - Landkreis Cuxhaven (all municipalities; Stadt Cuxhaven duplicates of
    the city layer dropped): QGIS Server WMS
    `https://cuxland-gis.landkreis-cuxhaven.de/wms/extern/bebauungsplaene_gdi`
    (MRH list), layer "Geltungsbereich der Plaene (Flaeche)". Attributes:
    GetFeatureInfo `application/geo+json` with
    `FILTER=<layer>:"internalid" IS NOT NULL` over the Kreis extent (field
    names lowercase in filters) → 2,818 (GKZ, Stadt, Ortsteil, Nummer,
    Name, InternalID, PlanArt, RechtsDatum, ReferenzURL = PDF). Geometry is
    not returned there, so outlines come from the same service's GetMap
    `FORMAT=application/dxf&FORMAT_OPTIONS=MODE:NOSYMBOLOGY;LAYERATTRIBUTES:internalid`
    (one DXF layer per InternalID, closed LWPOLYLINE rings, EPSG:25832;
    rings combined even-odd) → 2,815 joined; 2,431 added after dedupe.
  - Schaumburg (part): NOLIS `https://navigator.sachsenhagen.de` (354;
    Obernkirchen, SG Niedernwöhren, SG Sachsenhagen; municipality from AGS).
- Heidekreis: see the district sweep above (Kreis ArcGIS on egov3.heidekreis.de).
- Landkreis Uelzen: only Rosche has outlines (Minonexus, 99, unnamed);
  `gis.rosche.de` resolves but times out. No public plan service for the
  Kreis or the other municipalities found (the MRH list only has the
  Kreis' Regionales Raumordnungsprogramm).
- Gifhorn (03151009): Minonexus outlines only (286, source "stadt:GIFHORN",
  no name/number/document). The city lists plan PDFs per Ortsteil on
  stadt-gifhorn.de but publishes no geodata service; gis.gifhorn.de is a
  login-only ZEUS WebServices portal (not used). No key links the PDFs to
  the outlines, so the outlines stay unnamed.
- Uelzen (03360025): not loaded. The Hansestadt publishes single plan
  documents (Begründung/Umweltbericht PDFs) only; no map service for the
  city or the Landkreis was found and Minonexus has no Uelzen outlines.
  (The Niedersachsen metadata catalogue was down for maintenance and the
  EU INSPIRE catalogue unreachable on 2026-11-30 — worth one more look.)
- Empty-date placeholders (1899-12-30 / 1900-01-01) are stored as NULL.
- Lüneburg (03355022): not loaded. The Hansestadt's plans are only in the
  district's TerraWeb viewer (geoportal.lklg.net), entered via a guest
  login and drawn by a session-bound MapServer with HTML popups — no data
  service. The district's public WMS/WFS covers the other municipalities
  only. Minonexus outlines (no names) remain.
- Minonexus: "© Minonexus GmbH, CC BY 4.0 (Zusammenstellung)".
  Municipality from the AGS via BKG VG250. Legal status is not stated by
  Minonexus, so `status` stays NULL.
- Saarland duplicates in Minonexus were dropped by geometry (IoU ≥ 0.6):
  3,002 of 3,003.
- Bayern/DiPlanPortal: the listing pages at most 10,000 results, so Bavaria
  is listed by bbox quadtree (44,820 unique ids of 44,826 reported). One
  detail call per plan (~3/s at 6 connections, ~4 h). The `contact` block
  (phone, e-mail, address) is dropped before anything is written to disk.
  Final load (2026-11-30): 44,816 DiPlan plans (named, status, document or
  portal link), then the RIWA (vianovis) per-Landkreis/Gemeinde layers on
  `https://wms1.riwagis.de/geoserver/<workspace>/ows` (`*_bp_rechtskraft`,
  `*_bp_im_verfahren`, enumerated from the public GetCapabilities; same
  popup-HTML extraction as Niedersachsen; kept only when `gemeinde_id` is a
  Bavarian AGS) → 57,383 more named plans after per-layer IoU dedupe
  (Landkreis layers before Gemeinde layers), then Minonexus for the rest
  (~9,400 unnamed outlines). The statewide RIWA workspace `bayern_bp`
  answers 401 and is not used. Günzburg's layers return a server
  exception. München (305 outlines, not on DiPlanPortal): the city
  GeoServer answers "ServiceUnavailable" for WFS and the open-data portal
  lists no plan dataset → outlines only.
- Access: only public endpoints — no CAPTCHA, token or non-public service id
  was worked around (Bayern's xplanbox WFS ids stay unused).

## Per-Land detail and gotchas

### 01 Schleswig-Holstein — content (partial coverage)
- WFS: `https://sh.xplanungsplattform.de/xplansyn-wfs/services/xplansynwfs`
  (302 → sh.xplanboxcloud.dataport.de; follow redirects). BP_Plan 791,
  BP_BaugebietsTeilFlaeche 3,915, FP_Plan 106.
- Alternative snapshot: `https://service.gdi-sh.de/WFS_SH_PLANUNG` (702 plans,
  older). Native XPlanGML 6.0 per plan via wfs60 StoredQuery `PlanName`.
- License: dl-de/by-2.0 — in WFS_SH_PLANUNG `<ows:Fees>`, GDK record
  dab5de7e-1c79-4744-a1c4-65f179e40eb4, and per-plan datasets on
  opendata.schleswig-holstein.de (798 datasets).
- Coverage caveat: only municipalities that delivered to the platform —
  a fraction of all SH plans, growing. The INSPIRE "Geplante Bodennutzung"
  WFS SH forbids secondary data stocks — avoided; the XPlanung services carry
  the open license.
- Docs: per-plan PDFs via xplan-dokumente-api, raster/vector WMS per plan id.

### 02 Hamburg — content (~69% of plans vectorized)
- Reputedly "fully digitized"; in the open WFS 2,111 of 3,049 plans carry
  BaugebietsTeilflächen, the other 938 (mostly older plans) are outline +
  scan only. Many legacy plans set Z/GFZ rather than GRZ (GRZ filled on ~33%
  of zones) — absent values stay NULL.
- WFS: `https://hh.xplan.diplanung.de/xplansyn-wfs/services/xplansynwfs`
  — BP_Plan 3,049, BP_BaugebietsTeilFlaeche 23,162. OGC API twin (GeoJSON):
  `https://api.hamburg.de/datasets/v1/xplan` (247 collections).
- License: dl-de/by-2.0, "Freie und Hansestadt Hamburg, Behörde für
  Stadtentwicklung und Wohnen" (WFS Fees + Transparenzportal dataset
  "XPlanungsdaten Hamburg").
- Attributes seen live: besondereArtDerBaulNutzung(+Wert), GRZ, Z, bauweise,
  dachform; BP_Plan carries full textliche Festsetzungen inline (`texte`).
- Gotcha: `geodienste.hamburg.de/HH_WFS_xplan_dls` looks right but holds only
  3 plans — a stub; do not use.
- Scans: HH_WMS_Cache_Rasterplan + deterministic daten-hamburg.de PDF URLs.

### 03 Niedersachsen — none statewide
- No statewide B-Plan WFS/bulk exists (verified). Per-municipality services
  only (Osnabrück, Hildesheim, Wolfsburg …) — heterogeneous.
- FNP: "PlanDigital" per-municipality MapServer WFS
  (`https://testportal-plandigital.de/ows/<AGS-without-leading-0>/fplan`),
  dl-de/zero-2.0, flattened XPlanung FNP Darstellungen (allgArtDerBaulNutzung,
  GFZ) — host literally named "testportal" but is the GDK production link.
  B-Plan path does not exist. Candidate for a later FNP layer, not v1.
- Statewide geoportal was down for maintenance on probe day.

### 04 Bremen — content (small vectorized share)
- WFS: `https://hb.xplanungsplattform.de/xplansyn-wfs/services/xplansynwfs`
  — BP_Plan 1,491 but only 412 BaugebietsTeilflächen: most plans are
  boundary + scan (per-plan `bp_<nr>.pdf` via xplan-dokumente-api).
- License: CC-BY, "Stadtgemeinde Bremen, Die Senatorin für Bau, Mobilität und
  Stadtentwicklung" (GDK 7952F580-BE4F-41C5-859A-84357B468F72; exact CC-BY
  version not stated in the record).
- Gotcha: some outlines flagged `ANPASSUNG_UMRING` (being corrected).

### 05 Nordrhein-Westfalen — boundaries + links (the biggest index)
- OGC API: `https://ogc-api.nrw.de/inspire-lu-bplan/v1` ("Räumliche Pläne
  nach BauGB"); bulk GeoPackage refreshed nightly:
  `https://www.opengeodata.nrw.de/produkte/infrastruktur_bauen_wohnen/bauleitplanung/bplan_EPSG25832_GeoPackage.zip` (~179 MB).
- License: **dl-de/by-2.0** (the API's rel="license" link; open.nrw dataset
  ccd26dd4-239b-4ac5-be56-dccb5babd24f). Earlier assumption "zero" was wrong.
- 74,966 plans: 69,431 B-Pläne, 1,941 FNP, 2,447 Innen-/Außenbereichssatzungen,
  1,147 sonstige. Attributes: officialTitle, planTypeName, processStepGeneral,
  validFrom, kommune, gkz, officialDocument (scan PDF), texturl (textliche
  Festsetzungen PDF).
- Gotchas: xplanung.gdi.nrw is dead (NXDOMAIN); municipal xplansyn instances
  (KRZN) exist but were unreachable on probe day; PDF links point at municipal
  servers and can rot.

### 06 Hessen — none statewide (fragmented)
- bauleitplanung.hessen.de is a link directory, no services. 68 open-data
  XPlanung datasets per Kreis/Kommune; best: Hochtaunuskreis XPlanGML 6.0 WFS
  (1,130 plans, umringe + Sachdaten + PDF links, dl-de/by-2.0), LK Fulda
  cc-zero outlines. Some municipal WFS are non-commercial — check
  AccessConstraints per service before any future ingest.
- 2026-11-30: municipal/Kreis/Regionalverband services loaded (`dl_he`,
  `add_he` → `run_he`, `reload_bplan_he.sh`); Minonexus keeps only the
  outlines those lack (26,320 Minonexus duplicates of named plans dropped).
  Same per-group dedupe as Niedersachsen (IoU ≥ 0.6 vs everything loaded
  before). Catalogue that found most of them: Geoportal Hessen
  `https://www.geoportal.hessen.de/spatial-objects/?f=json` (256
  registered WFS with access URL + license).
  - Cities (JSON/ArcGIS): Frankfurt planAS QGIS WFS
    `planas.frankfurt.de/wms/bebauungsplaene_geltungsbereiche` (bplan_rv
    1,219 + bplan_iv 148; link = planAS deep link), Wiesbaden o-sp.de WFS
    `geodata.o-sp.de/service/wiesbaden.cgi` (556, dl-de/by-2.0), Darmstadt
    GeoServer `geowebdienste.darmstadt.de/geoserver/DA-Planen/wfs` (569, of
    which 239 have no geometry; number only, PDF link; WFS 1.1.0 rejects
    STARTINDEX/SRSNAME), Rodgau MapServer WFS (189), Kassel ArcGIS
    `geoportal.kassel.de/…/B_Plan/MapServer` 3 + 6 (city) + 4 (Landkreis
    Kassel 2,202), Regionalverband FrankfurtRheinMain ArcGIS (467;
    RECHTSKR 9999-12-31 = unknown), Gießen, Hanau, Fulda (AGOL; ASP_*
    contact fields excluded), Herborn, Aßlar, Hüttenberg, Sinn,
    Eschenburg, Schöffengrund, Gernsheim, Stadtallendorf (AGOL; several
    have only local file paths → no link), Wetteraukreis ArcGIS
    `gis.wetterau.de/…/WKBPlan_WMS/MapServer/0` (2,201).
  - GML WFS (`dl_he_gml`, property lists from DescribeFeatureType minus
    contact fields): Landkreis Fulda GeoServer
    `gmsck09.kc-systemhaus.de/geoserver/BPLKFD/wfs` (2,878; ASP_* never
    requested); GDI-Südhessen deegree `www.gdi-inspireumsetzer.de/ows/services/<id>_wfs`
    `ft1:Planung` with `NAMESPACES=xmlns(ft1,…/hale/{shp|gpkg})` for
    Bergstraße, Hochtaunus, Rheingau-Taunus, Limburg-Weilburg, Groß-Gerau,
    Odenwald and 13 towns (dl-de/by-2.0); Nordhessen/Nordosthessen,
    Vogelsberg and Marburg-Biedenkopf per-Gemeinde services listed in
    `scripts/ingest/he_bplan_wfs.txt` (123; Bebra/Melsungen titles are
    codes like `632003_2268_Nr10_000` → number/name parsed). Several of
    these state non-commercial use — covered by the project's
    licenses-assumed decision, recorded here.
  - Not found / not loaded: Offenbach am Main (geoportal 403), Kreis
    Offenbach (WMS only), Landkreis Gießen (WMS only), Marburg city,
    Rüsselsheim beyond the GDI service, Bad Homburg, Wetzlar, Oberursel,
    Bensheim, Limburg city — where Kreis services cover them they are in.

### 07 Rheinland-Pfalz — metadata umringe + scans (14,673 ingested)
- WFS (MapServer): `https://www.geoportal.rlp.de/cgi-bin/mapserv?map=/data/mapbender/tools/wms_extent/metadata_bplan.map`
  type `gdi-rp:bplan_polygon`, 14,950 polygons; OGC API facade
  `/spatial-objects/557` (limit must be 1,5,10,20,…). dl-de/by-2.0.
- Per plan: ISO metadata id `BPlan.<AGS>.<n>.<m>` → deterministic scan
  `https://komserv4gdi.service24.rlp.de/BPlan2/<AGS>_<Gemeinde>/pdf/BPlan.<AGS>.<n>.<m>.plan.pdf`.
- Attributes are metadata-ish (title, abstract, lastchanged — refreshed daily).

### 10 Saarland — not loaded (license unclear)
- Per-Gemeinde INSPIRE PLU WFS (state-hosted, ~35 services) + statewide
  raster WMS of scans. No named open license: "Viewing kostenfrei", copyright
  retained. Until the LVGL states a dl-de/CC license, nothing is ingested;
  the tool says so.

### 11 Berlin — boundaries + scan links (dl-de/zero-2.0)
- WFS: `https://gdi.berlin.de/services/wfs/bplan`: b_bp_fs (2,852 festgesetzt),
  a_bp_iv (1,196 im Verfahren), c_bp_ak (72 außer Kraft). EPSG:25833; GeoJSON
  output works (deegree; axis order auto-checked at ingest).
- Per-plan scan PDF in `scan_www` (`<bezirk>.gis-broker.de/bplaene/<planid>.pdf`),
  `inhalt` holds a free-text use summary. No Festsetzungen openly (DiPlan
  Berlin is migrating ~3,000 plans to XPlanung; no public endpoint yet).
- Gotcha: the advertised INSPIRE PLU bulk ZIP is 404 — WFS is the only path.
- FNP WFS (fnp_ak, 6,641 polygons with coarse Nutzung/GFZ classes) exists —
  not ingested in v1.

### 12 Brandenburg — boundaries (no links)
- WFS (GeoServer): `https://plis-bb.de/plisproject/inspire/index.php/geoserver/bebauungsplaene_rechtswirksam_wfs/wfs`,
  bp_rechtswirksam_flaechen 7,903 (covers BB and Berlin — Berlin rows dropped
  at ingest). GeoJSON/SHAPE-ZIP output verified. dl-de/by-2.0, GL
  Berlin-Brandenburg (GovData "Download rechtswirksame Bebauungspläne…", HVD).
- Coarse attributes (bp_t_haupt main use, bp_t_part plan type); **no document
  links at all** — plan docs live on municipal sites / UVP-Verbund.
- Per-Kreis FNP workspaces exist (18) — not ingested in v1.

### 13 Mecklenburg-Vorpommern — boundaries + links
- WFS (MapServer): `https://www.geodaten-mv.de/dienste/bauleitplan_wfs`:
  B_Plan_wfs 11,104, SO_Plan_wfs 160, F_Plan_wfs 1,762 (FNP not ingested).
  GeoJSON output verified. dl-de/by-2.0, Ministerium für Inneres und Bau M-V.
- Every plan links its Bauportal-MV page (`link`) with scans/PDFs.
- Source disclaims completeness/currency — mirrored in our coverage note.

### 14 Sachsen — boundaries via ArcGIS REST
- No WFS; RAPIS ArcGIS REST is the open channel:
  `https://rapis.ipm-gis.de/arcgis/rest/services/WMS_BPLAN/MapServer/3/query`
  (Geltungsbereiche in Kraft, 7,298). dl-de/by-2.0, attribution
  "RAPIS Sachsen, <Monat/Jahr>" (rapis.sachsen.de Nutzungshinweise).
- Nutzungsarten layer (39,502 BauNVO-style category polygons, no GRZ/GFZ) and
  FNP layers (185k polygons) exist — not ingested in v1 (no plan join, no
  Maß der baulichen Nutzung).
- Gotchas: contractor host (ipm-gis.de) could move; DIGROK is secondary
  digitization by the Landesdirektion; no document links in the data.

### 15 Sachsen-Anhalt — content (statewide XPlanSynWFS)
- WFS: `https://xplan2.geodatenportal.sachsen-anhalt.de/xplansyn-wfs/services/xplansynwfs`
  — BP_Plan 5,702, BP_BaugebietsTeilFlaeche 23,522, FP_Plan 273. Actively
  growing (newest technHerstellDatum 2026-11-10).
- License: **dl-de/zero-2.0** (GDK record 39a90f18-2498-4aa2-bd9d-d330b4b0faf4
  "XPlanung in Sachsen-Anhalt"). The WFS capabilities' literal "test-fees" is
  a deegree placeholder — the catalog record governs.
- Festsetzungen seen live: allg/besondereArtDerBaulNutzung(+Wert), GRZ, BMZ,
  GFZ in schema; mix of fully vectorized and teilvektoriell plans.
- Docs: per-plan xplan-dokumente-api URLs in externeReferenz.

### 16 Thüringen — boundaries + PDF + georeferenced raster
- Bulk XPlanGML 6.1 (28 MB, Stand 2026-09-28):
  `https://www.geoproxy.geoportal-th.de/download-service/opendata/giz/Bauleitplanung_XPlanung.gml`
  — BP_Plan/FP_Plan only (despite its reputation, no Festsetzungen). WFS
  `kommunal:komm_bp` 6,392 / `komm_fnp` 321 with per-plan `Planunterlagen`
  (PDF) and `Georeferenzierter_Plan` (raster ZIP) URLs.
- License: CC BY 4.0, "© GDI-Th" (WFS/WMS Fees + GeoMIS record bbd44ccc…).
- Gotchas: geoportal.thueringen.de sits behind a Link11 CAPTCHA — use
  www.geoproxy.geoportal-th.de (and follow the www. redirect). The georef.
  raster ZIPs make TH the best Layer-3 (AI digitization) candidate later.

### 08 Baden-Württemberg — boundaries (partial statewide aggregation)
- WFS: `https://www.geoportal-raumordnung-bw.de/ows/services/org.1.e1abbdc5-f886-406b-b3f7-64fe9152d024_wfs`
  (hale connect), XPlanGML 6.0, BP_Plan + BP_Bereich only; 31,554 plans.
  ATOM bulk GML exists. dl-de/by-2.0, attribution "© Daten aus dem Geoportal
  Raumordnung Baden-Württemberg" (stated inside GetCapabilities Fees).
- Coverage caveat: fed by municipalities; roughly a third of BW's known plan
  areas — the rest sit in ~795 municipal services (Komm.ONE, hale connect).
  No document links in the data.

### 09 Bayern — not loaded (license forbids derived data)
- The old Bauleitplanungsportal is switched off (redirects to DiPlan;
  BayernAtlas legacy access ends 31.12.2026). Statewide channels today:
  - WMS "Bauleitpläne Bayern (Umringe)" `gdiserv.bayern.de/bauleitplanung/wms`
    and the DiPlan mirror WMS — both **CC BY-ND 4.0** (GetFeatureInfo carries
    planname, scanurl/texturl etc., but ND forbids derivative datasets).
  - DiPlanPortal JSON API (`portal.diplanung.de/backend/api/plans/?filter[federalState]=BY`,
    44,826 plans, GeoJSON Geltungsbereich per plan) — **no stated license**.
  - A by.xplan.diplanung.de XPlanWMS proves vector Festsetzungen exist
    server-side; no public WFS ids.
- Consequence: nothing ingested. Revisit when StMB states an open license
  (contact: xplanung@stmb.bayern.de) or DiPlan publishes licensed downloads.

### Aggregators (evaluated, not used)
- **Minonexus `bauleitplan-geltungsbereiche-deutschland`** (GitHub, data via
  data.minonexus.com, per-Land GeoPackages, stand 2026-11-12, weekly):
  layered licensing — Minonexus's compilation share CC BY 4.0, but **each
  geometry keeps its source license** (incl. CC BY-ND for Bavaria and
  `keine-angabe` sources relying on a §5 UrhG theory), and the public edition
  masks name/nummer/rechtsstand/gemeinde/links. Verdict: not used — per-feature
  license bookkeeping plus masked attributes (we need name + link) make our
  direct per-Land harvest both cleaner and legally clearer. Possible later
  gap-filler for NI/HE after per-source review.
- **National INSPIRE PLU service: does not exist** (only per-Land/municipal;
  the sole Germany-wide PLU dataset is the maritime EEZ plan).
- **XLeitstelle** publishes the standard/validator/test data, no aggregated
  plan data and no service registry.
- **portal.diplanung.de** is becoming the national portal (BY fully loaded,
  BB starting) but states no open-data license for its API today.

## What the product says (honesty contract)

- `get_zoning` names, in every response, the Länder with vectorized content
  vs boundaries only, and states that a missing plan never means no plan
  exists.
- Boundary-level plans render as "B-Plan <name> — Inhalt nicht offen
  digitalisiert" with the document link where one exists.
- `inside_bplan` is a derived signal (point in a loaded Geltungsbereich,
  §30 BauGB area); it is NOT an Innen-/Außenbereich determination — §34/§35
  status is not derivable from this dataset and is never claimed.
- Attribution per Land travels in the `source` field of every plan row.
