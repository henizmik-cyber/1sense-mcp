/** Ranks Bodenrichtwert zones that share one outline (stacked uses, e.g.
 * Acker / Grünland / Wald in Rheinland-Pfalz): building land, then public,
 * Acker, Grünland, other farmland, other, forest. The parcel's actual use is
 * not in the open data; this matches scripts/ingest/derive_attributes.tie_rank,
 * so the first-listed value is the one the map and the parcel attributes use. */
const BUILDING = /^(W|WS|WR|WA|WB|WO|M|MD|MDW|MI|MU|MK|M1|M2|G|GE|GI|GP|S|SE|SO)$/;
const PUBLIC = /^(GB|GF)$/;
const FARM = /^(LW|L|LF|A|GR|EGA|SK|WG|KUP)$/;

export function tieRank(nutzungsart: string | null | undefined): number {
  if (!nutzungsart) return 5;
  const text = nutzungsart.trim();
  if (text.length > 6) {
    const low = text.toLowerCase();
    if (/forst|wald/.test(low)) return 4;
    if (/acker|grünland|landwirt/.test(low)) return 2.2;
    if (/gemeinbedarf/.test(low)) return 1;
    if (/wohn|misch|gemischt|kern|dorf|gewerb|industrie|sonder/.test(low)) return 0;
    return 3;
  }
  const parts = text.toUpperCase().split(/[/-]/);
  const head = parts[0];
  if (head === "LF" && parts.length > 1) return parts[1] === "F" ? 4 : 2.2; // Berlin "LF-F"
  if (head === "F") return 4;
  if (head === "A") return 2.0;
  if (head === "GR") return 2.1;
  const bare = head.replace(/\d+$/, "");
  if (BUILDING.test(head) || BUILDING.test(bare)) return 0;
  if (PUBLIC.test(head)) return 1;
  if (FARM.test(head) || FARM.test(bare)) return 2.2;
  return 3;
}

/** Keeps outlines in their given order (smallest first) and ranks the
 * values within each outline. */
export function orderStacked<T extends { geometry_key: string | null; nutzungsart: string | null }>(
  rows: T[],
): T[] {
  const firstSeen = new Map<string, number>();
  rows.forEach((r, i) => {
    const k = r.geometry_key ?? `#${i}`;
    if (!firstSeen.has(k)) firstSeen.set(k, i);
  });
  return rows
    .map((r, i) => ({ r, i, g: firstSeen.get(r.geometry_key ?? `#${i}`) as number, rank: tieRank(r.nutzungsart) }))
    .sort((a, b) => a.g - b.g || a.rank - b.rank || a.i - b.i)
    .map((x) => x.r);
}
