/** Place-name lookups for the Germany-wide parcel index (tables from
 * migrations/0003). Official Gemeinde names carry suffixes ("Hannover,
 * Landeshauptstadt", "Halle (Saale), Stadt"); a typed city is matched on a
 * normalized key and resolved to the exact stored names, which the shards
 * can then search through their municipality index. */

export function normalizePlace(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

const PREFIX =
  /^(stadtgemeinde|stadt|gemeinde|hansestadt|universitätsstadt|landeshauptstadt|flecken|markt|samtgemeinde) /;

/** Search keys for a stored name: the full name, the part before a comma
 * and the part before a parenthesis ("halle (saale), stadt" -> also
 * "halle (saale)" and "halle"). */
export function searchKeys(name: string): string[] {
  const full = normalizePlace(name);
  const keys = new Set([full]);
  const comma = full.split(",")[0].trim();
  if (comma) keys.add(comma);
  const paren = comma.split(" (")[0].trim();
  if (paren) keys.add(paren);
  // "Stadtgemeinde Bremerhaven", "Hansestadt Rostock" -> also the bare name.
  for (const k of [...keys]) {
    const bare = k.replace(PREFIX, "");
    if (bare) keys.add(bare);
  }
  return [...keys];
}

export interface PlaceMatch {
  land: string;
  name: string;
}

export async function resolveMunicipalities(env: Env, city: string): Promise<PlaceMatch[]> {
  const { results } = await env.DB.prepare(
    "SELECT DISTINCT land, name FROM municipalities WHERE search_key = ?",
  )
    .bind(normalizePlace(city))
    .all<PlaceMatch>();
  return results;
}

const KREIS_PREFIX =
  /^(landkreis|kreisfreie stadt|stadtkreis|kreis|region|städteregion|regionalverband|bezirk) /;

/** Gemeinden of a Kreis ("Region Hannover", "Landkreis Görlitz", "Görlitz"). */
export async function resolveKreis(env: Env, kreis: string): Promise<PlaceMatch[]> {
  let key = normalizePlace(kreis);
  const keys = new Set([key]);
  for (let bare = key.replace(KREIS_PREFIX, ""); bare && bare !== key; ) {
    keys.add(bare);
    key = bare;
    bare = key.replace(KREIS_PREFIX, "");
  }
  // The most specific key that matches wins ("landkreis görlitz" before "görlitz").
  for (const k of keys) {
    const { results } = await env.DB.prepare(
      "SELECT DISTINCT land, municipality AS name FROM kreise WHERE search_key = ?",
    )
      .bind(k)
      .all<PlaceMatch>();
    if (results.length > 0) return results;
  }
  return [];
}

/** Fills gemarkung_name in place for rows that lack it, with one query. */
export async function fillGemarkungNames<
  T extends { land: string; gemarkung_nr: string; gemarkung_name: string | null },
>(env: Env, rows: T[]): Promise<void> {
  const missing = new Map<string, T[]>();
  for (const r of rows) {
    if (r.gemarkung_name) continue;
    const k = `${r.land}|${r.gemarkung_nr}`;
    missing.set(k, [...(missing.get(k) ?? []), r]);
  }
  if (missing.size === 0) return;
  const keys = [...missing.keys()].slice(0, 100);
  try {
    const { results } = await env.DB.prepare(
      `SELECT land, gemarkung_nr, name FROM gemarkungen
       WHERE land || '|' || gemarkung_nr IN (${keys.map(() => "?").join(", ")})`,
    )
      .bind(...keys)
      .all<{ land: string; gemarkung_nr: string; name: string }>();
    for (const g of results) {
      for (const r of missing.get(`${g.land}|${g.gemarkung_nr}`) ?? []) {
        r.gemarkung_name = g.name;
      }
    }
  } catch {
    // best-effort: the number is still shown
  }
}
