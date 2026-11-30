/** Current tileset files in R2 (served under /map/tiles/). The website map
 * and the in-chat map view both read these, so they never disagree. Bump the
 * version here after uploading a new file (a new name busts every cache). */
export const PARCELS_TILESET = "parcels_v7.pmtiles";

/** Länder whose parcel tiles carry actual use (ALKIS tatsächliche Nutzung). */
export const ACTUAL_USE_NOTE =
  "Noch nicht für Schleswig-Holstein und Thüringen; für Bayern gibt es keine offenen Flurstücke, die Nutzung zeigt dort die eigene Ebene „Nutzung“.";

/** True once PARCELS_TILESET carries au/ap/a2/pk/site/sn/sa (build_parcel_join.py + tile-join). */
export const ACTUAL_USE_IN_TILES = true;
