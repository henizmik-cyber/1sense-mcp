import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import {
  RESULT_SET_ID,
  RESULT_SET_TTL_DAYS,
  describeCriteria,
  loadResultSet,
  newResultSetId,
  parcelMapUrl,
  storeResultSet,
} from "../src/lib/result-sets.js";
import { handleResultsApi } from "../src/map-api.js";

const ROW = {
  id: "05315100100123", lat: 50.94, lng: 6.96, size_m2: 12000, municipality: "Köln", gemarkung: "Altstadt",
  flur: "001", asset_class: "commercial", brw_eur_m2: 450, est_land_value_eur: 5_400_000, bldg_count: 0,
  floor_area_m2: 0, sub110_km: 1.2, distance_km: null,
};

describe("result sets", () => {
  it("makes unguessable 10-character ids", () => {
    const ids = new Set(Array.from({ length: 200 }, newResultSetId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(RESULT_SET_ID);
  });

  it("stores a snapshot and loads it back until it expires", async () => {
    const now = Date.UTC(2026, 10, 30);
    const id = await storeResultSet(env.DB, {
      source: "mcp:search_parcels", criteria: { city: "Köln", min_m2: 10000 }, coverage_note: "NRW covered.", rows: [ROW],
    }, now);
    const set = await loadResultSet(env.DB, id, now);
    expect(set?.rows).toEqual([ROW]);
    expect(set?.summary).toBe("Köln · ab 1 ha");
    expect(set?.expires_at).toBe(Math.floor(now / 1000) + RESULT_SET_TTL_DAYS * 86400);
    expect(await loadResultSet(env.DB, id, now + (RESULT_SET_TTL_DAYS + 1) * 86400_000)).toBeNull();
    expect(await loadResultSet(env.DB, "../etc/pas", now)).toBeNull();
  });

  it("serves a set to the map and 404s unknown ids", async () => {
    const id = await storeResultSet(env.DB, { source: "test", criteria: { kreis: "Rhein-Kreis Neuss" }, coverage_note: null, rows: [ROW] });
    const ok = await handleResultsApi(new Request(`https://x/map/api/results?s=${id}`), env);
    const body = (await ok.json()) as { ok: boolean; rows: unknown[]; summary: string };
    expect(body.ok).toBe(true);
    expect(body.rows).toHaveLength(1);
    const missing = await handleResultsApi(new Request("https://x/map/api/results?s=AAAAAAAAAA"), env);
    expect(missing.status).toBe(404);
  });

  it("describes criteria in German", () => {
    expect(describeCriteria({ postcode: "41515", radius_km: 10, min_m2: 50000, asset_class: ["commercial", "special"],
                              max_substation_km: 2, min_substation_kv: 110, exclude: ["flood"] }))
      .toBe("PLZ 41515 + 10 km · ab 5 ha · Gewerbe/Sondergebiet · ≤ 2 km zum Umspannwerk ≥ 110 kV · ohne flood");
    expect(describeCriteria({})).toBe("Suche");
  });

  it("builds parcel deep links to our map", () => {
    expect(parcelMapUrl("05315100100123", 50.94, 6.96)).toBe("https://1sensedata.com/map?p=05315100100123#18/50.94000/6.96000");
  });
});
