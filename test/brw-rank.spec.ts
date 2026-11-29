import { describe, expect, it } from "vitest";
import { orderStacked, tieRank } from "../src/lib/brw-rank.js";

describe("stacked BRW zones", () => {
  it("ranks building land > public > Acker > Grünland > farmland > other > forest", () => {
    expect(["F", "GR", "A", "LW", "GB", "SF-KGA", "WA"].sort((a, b) => tieRank(a) - tieRank(b)))
      .toEqual(["WA", "GB", "A", "GR", "LW", "SF-KGA", "F"]);
    expect(tieRank("LF-F")).toBe(4);
    expect(tieRank("Wohnbaufläche")).toBe(0);
  });

  it("reorders only within one outline, keeping smallest-first outline order", () => {
    const rows = [
      { geometry_key: "small", nutzungsart: "F", v: 1 },
      { geometry_key: "small", nutzungsart: "A", v: 2 },
      { geometry_key: "big", nutzungsart: "W", v: 3 },
      { geometry_key: "small", nutzungsart: "GR", v: 4 },
    ];
    expect(orderStacked(rows).map((r) => r.v)).toEqual([2, 4, 1, 3]);
  });
});
