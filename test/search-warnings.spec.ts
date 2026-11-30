import { describe, expect, it } from "vitest";
import { searchWarnings } from "../src/lib/search-warnings.js";

const base = { sort: "area_desc", lands: ["05"], failedShards: 0 };
const codes = (w: { code: string }[]) => w.map((x) => x.code);

describe("search warnings", () => {
  it("say nothing when a plain size search needs no caveat", () => {
    expect(searchWarnings({ ...base, min_m2: 30000 } as never)).toEqual([]);
  });

  it("flag buildability for zoning, vacancy, use and floor-area searches", () => {
    for (const extra of [{ zoning: "WA" }, { has_building: false }, { asset_class: ["agricultural"] }, { min_floor_area_m2: 500 }]) {
      expect(codes(searchWarnings({ ...base, ...extra }))).toContain("no_planning_law");
    }
    expect(searchWarnings({ ...base, asset_class: ["agricultural"] })[0].text).toMatch(/nicht die tatsächliche Nutzung/);
  });

  it("name the Länder without open land values inside the search area", () => {
    const w = searchWarnings({ ...base, lands: ["05", "01", "14"], min_brw_eur_m2: 100 });
    const gap = w.find((x) => x.code === "brw_gaps");
    expect(gap?.text).toMatch(/Schleswig-Holstein/);
    expect(gap?.text).toMatch(/Sachsen \(außer\/except Leipzig, Chemnitz, Dresden\)/);
    expect(gap?.text).not.toMatch(/Nordrhein-Westfalen/);
    expect(codes(searchWarnings({ ...base, min_brw_eur_m2: 100 }))).not.toContain("brw_gaps");
  });

  it("mark value as an estimate, buildings as estimates, gaps and incomplete searches", () => {
    expect(codes(searchWarnings({ ...base, sort: "value_desc" }))).toContain("value_is_estimate");
    expect(codes(searchWarnings({ ...base, has_building: true }))).toContain("buildings_estimate");
    const bav = searchWarnings({ ...base, lands: ["08", "09"] }).find((x) => x.code === "coverage_gap");
    expect(bav?.text).toMatch(/Bayern/);
    expect(codes(searchWarnings({ ...base, failedShards: 1 }))).toContain("incomplete");
  });
});
