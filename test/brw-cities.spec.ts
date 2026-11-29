import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { INGESTED_LANDS } from "../src/lib/coverage.js";
import { getBodenrichtwert } from "../src/tools/bodenrichtwert.js";
import { makeCtx } from "./fixtures.js";

const insertParcel = (id: string, muni: string, lat: number, lng: number) =>
  env.DB_EAST.prepare(
    `INSERT OR IGNORE INTO parcels (id, land, gemarkung_nr, gemarkung_name, flur, zaehler, nenner,
      municipality, kreis, area_m2, centroid_lat, centroid_lng, minx, miny, maxx, maxy, geometry_key)
     VALUES (?1, '14', '1234', NULL, '001', ?2, NULL, ?3, ?3, 500, ?4, ?5, NULL, NULL, NULL, NULL, NULL)`,
  ).bind(id, id.slice(9, 14), muni, lat, lng).run();

describe("city-only Bodenrichtwerte (Sachsen)", () => {
  beforeAll(async () => {
    INGESTED_LANDS.add("14");
    await insertParcel("14123400100001", "Leipzig", 51.3405, 12.3745);
    await insertParcel("14123400100002", "Görlitz", 51.155, 14.99);
    const key = "geo/brw/14/14-gtest.json";
    await env.GEO.put(key, JSON.stringify({
      type: "Feature", properties: {},
      geometry: { type: "Polygon", coordinates: [[[12.37, 51.338], [12.38, 51.338], [12.38, 51.343], [12.37, 51.343], [12.37, 51.338]]] },
    }));
    await env.DB.prepare(
      `INSERT OR REPLACE INTO bodenrichtwerte (zone_id, brw_eur_m2, stand, nutzungsart, entwicklungszustand,
        municipality, minx, miny, maxx, maxy, geometry_key, land)
       VALUES ('14-L-test-W', 950, '2026-01-01', 'W', 'B', 'Leipzig', 12.37, 51.338, 12.38, 51.343, ?1, '14')`,
    ).bind(key).run();
  });

  it("returns a city zone with that city's source line", async () => {
    const res = await getBodenrichtwert(makeCtx(env), { parcel_id: "14123400100001" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect((res.data as { zones: { brw_eur_m2: number }[] }).zones[0].brw_eur_m2).toBe(950);
      expect((res.data as { source: string }).source).toMatch(/Leipzig/);
    }
  });

  it("explains city-only coverage for a parcel elsewhere in the Land", async () => {
    const res = await getBodenrichtwert(makeCtx(env), { parcel_id: "14123400100002" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data).toBeNull();
      expect(res.coverage_note).toMatch(/map image/);
      expect(res.coverage_note).toMatch(/Leipzig, Chemnitz, Dresden only/);
    }
  });
});
