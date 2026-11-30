import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { INGESTED_LANDS } from "../src/lib/coverage.js";
import { searchParcels } from "../src/tools/parcels.js";
import { handleSearchApi } from "../src/map-api.js";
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

  it("filters by substation distance, voltage class and exclusion areas", async () => {
    // 02: 5000 m², 1.2 km to 110 kV, 9 km to 380 kV, in a flood area
    // 04: 8000 m², 2.5 km to 110 kV, 2.6 km to 380 kV, clean
    await env.DB_EAST.batch([
      env.DB_EAST.prepare(`INSERT OR REPLACE INTO parcel_grid VALUES ('15999900100002', 1200, 5000, 9000, 110, 'node/1')`),
      env.DB_EAST.prepare(`INSERT OR REPLACE INTO parcel_grid VALUES ('15999900100004', 2500, 2600, 2600, 380, 'way/2')`),
      env.DB_EAST.prepare(`INSERT OR REPLACE INTO parcel_site VALUES ('15999900100002', 0, 0, 0, 0, 40, 12.5, 3, 0)`),
      env.DB_EAST.prepare(`INSERT OR REPLACE INTO parcel_site VALUES ('15999900100004', 0, 0, 0, 0, 0, 0, 0, 0)`),
    ]);
    const near = await searchParcels(makeCtx(env), { city: "Teststadt", max_substation_km: 3 });
    expect(ids(near).sort()).toEqual(["15999900100002", "15999900100004"]);
    const ehv = await searchParcels(makeCtx(env), { city: "Teststadt", max_substation_km: 3, min_substation_kv: 380 });
    expect(ids(ehv)).toEqual(["15999900100004"]);
    const dry = await searchParcels(makeCtx(env), { city: "Teststadt", exclude: ["flood"] });
    expect(ids(dry)).toEqual(["15999900100004"]);
    const sorted = await searchParcels(makeCtx(env), { city: "Teststadt", sort: "substation_asc" });
    expect(ids(sorted).slice(0, 2)).toEqual(["15999900100002", "15999900100004"]);
    expect(sorted.ok && sorted.coverage_note).toMatch(/not public/);
    if (near.ok) {
      const p = (near.data as { parcels: { id: string; siting: { substations: { nearest_km: Record<string, number> }; constraints_pct: { flood: number }; grid_capacity: string } | null }[] }).parcels
        .find((x) => x.id === "15999900100002");
      expect(p?.siting?.substations.nearest_km["110kv"]).toBe(1.2);
      expect(p?.siting?.constraints_pct.flood).toBe(40);
      // The capacity statement and source notes are given once per result.
      expect((near.data as { siting_sources: { grid_capacity: string } }).siting_sources.grid_capacity).toMatch(/not public/);
      expect(p?.siting && "grid_capacity" in p.siting).toBe(false);
    }
  });

  it("serves the map's server-side search with short filter codes", async () => {
    const res = await handleSearchApi(
      new Request("https://x/map/api/search?bbox=11.8,51.4,12.0,51.6&sub_km=3&sub_kv=380&exclude=flood", {
        headers: { "cf-connecting-ip": "203.0.113.9" },
      }),
      env,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { parcels: { id: string }[]; note: string };
    expect(body.parcels.map((p) => p.id)).toEqual(["15999900100004"]);
    expect(body.note).toMatch(/not public/);
  });

  it("rejects an oversized bbox without a city", async () => {
    const res = await searchParcels(makeCtx(env), { bbox: [6, 50, 9, 52] });
    expect(res.ok).toBe(false);
  });
});
