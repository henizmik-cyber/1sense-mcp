import { describe, expect, it } from "vitest";
import { type AskParams, toSearchArgs } from "../src/lib/ask.js";
import { matchesActualUse } from "../src/lib/actual-use.js";

const empty: AskParams = {
  understood: true, city: null, kreis: null, postcode: null, radius_km: null, min_m2: null, max_m2: null,
  actual_use: [], min_site_m2: null, asset_class: [], min_brw_eur_m2: null, max_brw_eur_m2: null,
  min_land_value_eur: null, max_land_value_eur: null, has_building: null, max_substation_km: null,
  min_substation_kv: null, exclude: [], sort: null, zoning: null, owner_request: false, not_mapped: null,
};

describe("chat search mapping", () => {
  it("uses the place when one is named, the map view otherwise", () => {
    const view = [6.9, 50.9, 7.0, 51.0];
    expect(toSearchArgs({ ...empty, city: "Köln", min_m2: 30000 }, view)).toMatchObject({ city: "Köln", min_m2: 30000, bbox: undefined });
    expect(toSearchArgs({ ...empty, min_m2: 30000 }, view)).toMatchObject({ bbox: view, city: undefined });
  });

  it("keeps a radius only with a postcode or a city", () => {
    expect(toSearchArgs({ ...empty, postcode: "51063", radius_km: 5 }, null).radius_km).toBe(5);
    expect(toSearchArgs({ ...empty, radius_km: 5 }, [1, 2, 3, 4]).radius_km).toBeUndefined();
  });

  it("never turns a zoning wish into a filter", () => {
    const a = toSearchArgs({ ...empty, city: "Lienen", zoning: "Gewerbegebiet", has_building: false }, null);
    expect(a.zoning).toBe("Gewerbegebiet");
    expect(a.asset_class).toBeUndefined();
  });
});

describe("actual-use matcher", () => {
  it("matches the dominant use, parking as second use, and site size", () => {
    expect(matchesActualUse(["parking", "", 0], 12000, ["parking"], undefined)).toBe(true);
    expect(matchesActualUse(["retail_services", "parking", 0], 12000, ["parking"], undefined)).toBe(true);
    expect(matchesActualUse(["road", "", 0], 12000, ["parking"], undefined)).toBe(false);
    expect(matchesActualUse(["industrial", "", 60000], 8000, ["industrial"], 50000)).toBe(true);
    expect(matchesActualUse(["industrial", "", 0], 8000, [], 50000)).toBe(false);
    expect(matchesActualUse(undefined, 8000, [], undefined)).toBe(false);
  });
});
