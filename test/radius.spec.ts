import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { INGESTED_LANDS } from "../src/lib/coverage.js";
import { searchParcels } from "../src/tools/parcels.js";
import { handleSearchApi } from "../src/map-api.js";
import { makeCtx } from "./fixtures.js";

type P = { id: string; distance_km?: number };
const parcels = (res: Awaited<ReturnType<typeof searchParcels>>) =>
  res.ok ? (res.data as { parcels: P[] }).parcels : [];

// Centre 50.9 N / 11.0 E. One degree of longitude there is ~70.3 km.
const C: [number, number] = [11.0, 50.9];
describe("search_parcels radius / postcode", () => {
  beforeAll(async () => {
    INGESTED_LANDS.add("16");
    const rows: [string, number, number][] = [
      ["16888800100001", 11.0, 50.9],                 // 0 km
      ["16888800100002", 11.0, 50.9 + 2 / 110.574],   // 2 km north
      ["16888800100003", 11.0 + 4 / 70.25, 50.9],     // ~4 km east
      ["16888800100004", 11.0 + 6 / 70.25, 50.9],     // ~6 km east
      ["16888800100005", 11.0 + 4 / 70.25, 50.9 + 4 / 110.574], // ~5.66 km NE (inside bbox, outside 5 km)
    ];
    for (const [id, lng, lat] of rows) {
      await env.DB_EAST.prepare(
        `INSERT OR REPLACE INTO parcels (id, land, gemarkung_nr, gemarkung_name, flur, zaehler, nenner,
          municipality, kreis, area_m2, centroid_lat, centroid_lng)
         VALUES (?1, '16', '8888', 'Radiusmark', '001', ?2, NULL, 'Radiusstadt', 'Radiuskreis', 1000, ?3, ?4)`,
      ).bind(id, id.slice(9, 14), lat, lng).run();
    }
    await env.DB.prepare(
      `INSERT OR REPLACE INTO places (kind, land, code, name, context, search_key, minx, miny, maxx, maxy, cx, cy)
       VALUES ('plz', '16', '99999', '99999', 'Radiusstadt', '99999', 10.9, 50.8, 11.1, 51.0, ?1, ?2)`,
    ).bind(C[0], C[1]).run();
  });

  it("keeps parcels inside the circle, not just the bbox, nearest first", async () => {
    const res = await searchParcels(makeCtx(env), { center: C, radius_km: 5 });
    const ps = parcels(res);
    expect(ps.map((p) => p.id)).toEqual(["16888800100001", "16888800100002", "16888800100003"]);
    expect(ps[1].distance_km).toBeCloseTo(2, 1);
    expect(ps[2].distance_km).toBeCloseTo(4, 0);
    expect(res.ok && res.coverage_note).toContain("Radius 5 km");
  });

  it("resolves a postcode to its centre", async () => {
    const ps = parcels(await searchParcels(makeCtx(env), { postcode: "99999", radius_km: 7 }));
    expect(ps.map((p) => p.id)).toContain("16888800100004");
    expect(ps.map((p) => p.id)).toContain("16888800100005");
  });

  it("caps the radius and rejects unknown postcodes or a centre outside Germany", async () => {
    const res = await searchParcels(makeCtx(env), { center: C, radius_km: 500 });
    expect(res.ok && res.coverage_note).toContain("Radius 200 km");
    expect((await searchParcels(makeCtx(env), { postcode: "00000" })).ok).toBe(false);
    expect((await searchParcels(makeCtx(env), { center: [2.35, 48.85] })).ok).toBe(false);
  });

  it("honours an explicit sort over the distance default", async () => {
    const ps = parcels(await searchParcels(makeCtx(env), { center: C, radius_km: 7, sort: "area_desc" }));
    expect(ps).toHaveLength(5);
  });

  it("wide radius: nearest-first only, filters still apply", async () => {
    const bad = await searchParcels(makeCtx(env), { center: C, radius_km: 100, sort: "value_desc" });
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.error.message).toContain("nearest first");
    const near = parcels(await searchParcels(makeCtx(env), { center: C, radius_km: 200, limit: 2 }));
    expect(near.map((p) => p.id)).toEqual(["16888800100001", "16888800100002"]);
    expect(parcels(await searchParcels(makeCtx(env), { center: C, radius_km: 200, min_m2: 5000 }))).toHaveLength(0);
  });

  it("serves radius mode on the map search endpoint", async () => {
    const res = await handleSearchApi(
      new Request(`https://x.test/map/api/search?center=${C[0]},${C[1]}&radius_km=3&sort=distance_asc`,
        { headers: { "cf-connecting-ip": "203.0.113.77" } }),
      env,
    );
    const body = (await res.json()) as { parcels: { id: string; distance_km: number }[] };
    expect(body.parcels.map((p) => p.id)).toEqual(["16888800100001", "16888800100002"]);
    expect(body.parcels[0].distance_km).toBe(0);
  });
});
