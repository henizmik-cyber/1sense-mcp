import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { INGESTED_LANDS } from "../src/lib/coverage.js";
import { searchParcels } from "../src/tools/parcels.js";
import { makeCtx } from "./fixtures.js";

type P = { id: string; asset_class: string | null; est_land_value_eur: number | null;
  buildings: { count: number } | null };
const ids = (res: Awaited<ReturnType<typeof searchParcels>>) =>
  res.ok ? (res.data as { parcels: P[] }).parcels.map((p) => p.id) : [];

describe("search_parcels filters and sorting", () => {
  beforeAll(async () => {
    INGESTED_LANDS.add("15");
    const rows: [string, number, string | null, number | null, number | null][] = [
      // id, area, use_class, brw, bldg_count
      ["15999900100001", 1000, "residential", 200, 1],
      ["15999900100002", 5000, "commercial", 60, 0],
      ["15999900100003", 300, "residential", 900, 2],
      ["15999900100004", 8000, null, null, 0],
    ];
    for (const [id, area, cls, brw, bc] of rows) {
      await env.DB_EAST.prepare(
        `INSERT OR REPLACE INTO parcels (id, land, gemarkung_nr, gemarkung_name, flur, zaehler, nenner,
          municipality, kreis, area_m2, centroid_lat, centroid_lng, minx, miny, maxx, maxy, geometry_key,
          use_class, brw_eur_m2, est_land_value_eur, bldg_count, bldg_floor_area_m2)
         VALUES (?1, '15', '9999', 'Testmark', '001', ?2, NULL, 'Teststadt, Stadt', 'Landkreis Testkreis',
          ?3, 51.5, 11.9, NULL, NULL, NULL, NULL, NULL, ?4, ?5, ?6, ?7, ?8)`,
      ).bind(id, id.slice(9, 14), area, cls, brw, brw === null ? null : area * brw, bc, bc ? bc * 150 : 0).run();
    }
    for (const k of ["teststadt, stadt", "teststadt"]) {
      await env.DB.prepare(
        "INSERT OR IGNORE INTO municipalities (land, name, search_key) VALUES ('15', 'Teststadt, Stadt', ?)",
      ).bind(k).run();
    }
    for (const k of ["landkreis testkreis", "testkreis"]) {
      await env.DB.prepare(
        "INSERT OR IGNORE INTO kreise (land, kreis, municipality, search_key) VALUES ('15', 'Landkreis Testkreis', 'Teststadt, Stadt', ?)",
      ).bind(k).run();
    }
  });

  it("filters by asset class", async () => {
    const res = await searchParcels(makeCtx(env), { city: "Teststadt", asset_class: ["residential"] });
    expect(ids(res).sort()).toEqual(["15999900100001", "15999900100003"]);
  });

  it("sorts by estimated land value, missing values last", async () => {
    const res = await searchParcels(makeCtx(env), { city: "Teststadt", sort: "value_desc" });
    expect(ids(res)).toEqual(["15999900100002", "15999900100003", "15999900100001", "15999900100004"]);
  });

  it("filters by Bodenrichtwert range and buildings", async () => {
    const brw = await searchParcels(makeCtx(env), { city: "Teststadt", min_brw_eur_m2: 100 });
    expect(ids(brw).sort()).toEqual(["15999900100001", "15999900100003"]);
    const built = await searchParcels(makeCtx(env), { city: "Teststadt", has_building: true, sort: "area_asc" });
    expect(ids(built)).toEqual(["15999900100003", "15999900100001"]);
  });

  it("searches a Kreis through its Gemeinden", async () => {
    const res = await searchParcels(makeCtx(env), { kreis: "Testkreis", limit: 2 });
    expect(ids(res)).toEqual(["15999900100004", "15999900100002"]);
    const unknown = await searchParcels(makeCtx(env), { kreis: "Nirgendkreis" });
    expect(unknown.ok && unknown.coverage_note).toMatch(/No Kreis named/);
  });

  it("returns the derived fields, labelled", async () => {
    const res = await searchParcels(makeCtx(env), { city: "Teststadt", limit: 1, sort: "brw_desc" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const p = (res.data as { parcels: P[] }).parcels[0];
      expect(p.asset_class).toBe("residential");
      expect(p.est_land_value_eur).toBe(270000);
      expect(p.buildings?.count).toBe(2);
      expect(res.coverage_note).toMatch(/not a price/);
    }
  });

  it("rejects an oversized bbox without a city", async () => {
    const res = await searchParcels(makeCtx(env), { bbox: [6, 50, 9, 52] });
    expect(res.ok).toBe(false);
  });
});
