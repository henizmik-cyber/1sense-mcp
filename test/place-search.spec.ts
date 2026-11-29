import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { foldPlace, searchPlaces } from "../src/lib/place-search.js";
import { handlePlacesApi } from "../src/map-api.js";

describe("map search bar lookups", () => {
  beforeAll(async () => {
    const places: [string, string, string, string, string, string][] = [
      // kind, land, code, name, context, search_key
      ["gemeinde", "05", "05162012", "Grevenbroich", "Rhein-Kreis Neuss", "grevenbroich"],
      ["gemeinde", "05", "05315000", "Köln", "Nordrhein-Westfalen", "koeln"],
      ["gemarkung", "05", "4958", "Köln", "Köln", "koeln"],
      ["gemarkung", "05", "3211", "Frimmersdorf", "Grevenbroich", "frimmersdorf"],
      ["gemeinde", "15", "15002000", "Halle (Saale)", "Sachsen-Anhalt", "halle (saale)"],
      ["gemeinde", "15", "15002000", "Halle (Saale)", "Sachsen-Anhalt", "halle"],
    ];
    for (const [kind, land, code, name, context, key] of places) {
      await env.DB.prepare(
        `INSERT OR REPLACE INTO places (kind, land, code, name, context, search_key, minx, miny, maxx, maxy)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 6.5, 51.0, 6.7, 51.1)`,
      ).bind(kind, land, code, name, context, key).run();
    }
    for (const id of ["05321100600236", "05321100600237/0001", "05321100600237/0002"]) {
      await env.DB.prepare(
        `INSERT OR REPLACE INTO parcels (id, land, gemarkung_nr, gemarkung_name, flur, zaehler, nenner,
          municipality, kreis, area_m2, centroid_lat, centroid_lng)
         VALUES (?1, '05', '3211', 'Frimmersdorf', '006', '00236', NULL, 'Grevenbroich', 'Rhein-Kreis Neuss',
          1000, 51.057, 6.577)`,
      ).bind(id).run();
    }
  });

  it("folds like the Python builder", () => {
    expect(foldPlace("  Köln ")).toBe("koeln");
    expect(foldPlace("Mülheim an der Ruhr")).toBe("muelheim an der ruhr");
    expect(foldPlace("Rhein-Kreis  Neuss")).toBe("rhein kreis neuss");
    expect(foldPlace("Großenhain")).toBe("grossenhain");
  });

  it("finds Gemeinden and Gemarkungen by prefix, Gemeinde first", async () => {
    const hits = await searchPlaces(env, "Köl");
    expect(hits.map((h) => h.kind)).toEqual(["gemeinde", "gemarkung"]);
    expect(hits[0]).toMatchObject({ label: "Köln", bbox: [6.5, 51.0, 6.7, 51.1] });
    expect((await searchPlaces(env, "frimmers"))[0]).toMatchObject({ kind: "gemarkung", context: "Grevenbroich" });
  });

  it("returns a place once even when several of its keys match", async () => {
    const hits = await searchPlaces(env, "halle");
    expect(hits.filter((h) => h.label === "Halle (Saale)")).toHaveLength(1);
  });

  it("resolves a Flurstückskennzeichen to the parcel and its center", async () => {
    const [hit] = await searchPlaces(env, "05 3211 006 00236");
    expect(hit).toMatchObject({ kind: "parcel", id: "05321100600236", center: [6.577, 51.057] });
  });

  it("lists every Nenner when only the Zähler is typed", async () => {
    const hits = await searchPlaces(env, "053211006 00237");
    expect(hits.map((h) => h.id)).toEqual(["05321100600237/0001", "05321100600237/0002"]);
  });

  it("answers short or unknown input with no results", async () => {
    expect(await searchPlaces(env, "k")).toEqual([]);
    expect(await searchPlaces(env, "zzzz")).toEqual([]);
    expect(await searchPlaces(env, "09 1234 001 00001")).toEqual([]);
  });

  it("serves JSON over GET /map/api/places", async () => {
    const res = await handlePlacesApi(new Request("https://x.test/map/api/places?q=grev"), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; results: { label: string }[] };
    expect(body.results[0].label).toBe("Grevenbroich");
  });
});
