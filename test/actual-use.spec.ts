import { describe, expect, it } from "vitest";
import { ACTUAL_USE_LIVE, ACTUAL_USE_SEARCH, ACTUAL_USES, actualUseCondition, actualUseFacts } from "../src/lib/actual-use.js";

describe("actual use", () => {
  it("never filters in SQL before the D1 columns are loaded", () => {
    expect(ACTUAL_USE_LIVE).toBe(ACTUAL_USE_SEARCH === "d1");
  });

  it("maps a row to facts, with the site only when present", () => {
    expect(actualUseFacts({})).toBeUndefined();
    expect(actualUseFacts({ actual_use: "parking", actual_use_pct: 62, actual_use2: "road", parking_m2: 1200 }))
      .toEqual({ use: "parking", share_pct: 62, second_use: "road", parking_m2: 1200, site: null });
    expect(actualUseFacts({ actual_use: "industrial", site_id: "S050000012", site_parcels: 4, site_area_m2: 23000 })?.site)
      .toEqual({ id: "S050000012", parcels: 4, area_m2: 23000 });
  });

  it("matches car parks that are only the second use", () => {
    expect(actualUseCondition(["industrial"]).sql).toBe("actual_use IN (?)");
    expect(actualUseCondition(["parking", "retail_services"]))
      .toEqual({ sql: "(actual_use IN (?, ?) OR actual_use2 = 'parking')", binds: ["parking", "retail_services"] });
  });

  it("covers every code the ingest writes", () => {
    for (const c of ["residential", "parking", "storage", "utility", "farmstead", "garden", "other"]) {
      expect(ACTUAL_USES).toContain(c);
    }
  });
});
