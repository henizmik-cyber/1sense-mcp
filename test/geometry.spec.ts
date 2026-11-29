import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { geometryKeys, parcelGeometry } from "../src/lib/geometry.js";

const fc = (id: string) =>
  JSON.stringify({
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: { id }, geometry: { type: "Point", coordinates: [9, 48] } }],
  });

describe("parcel geometry lookup", () => {
  it("derives the BW bucket key first, whole file second", () => {
    expect(geometryKeys("08", "geo/parcels/08/3310/000.json", "16590")).toEqual([
      "geo/parcels/08/3310/000/66.json",
      "geo/parcels/08/3310/000.json",
    ]);
    expect(geometryKeys("05", "geo/parcels/05/2601/007.json", "00123")).toEqual([
      "geo/parcels/05/2601/007.json",
    ]);
  });

  it("reads the bucket, and falls back to the whole file", async () => {
    const a = { id: "08331000016590/0013", land: "08", zaehler: "16590", geometry_key: "geo/parcels/08/3310/000.json" };
    await env.GEO.put("geo/parcels/08/3310/000/66.json", fc(a.id));
    expect((await parcelGeometry(env, a)).geometry).not.toBeNull();

    const b = { id: "08331000000010", land: "08", zaehler: "00010", geometry_key: "geo/parcels/08/3310/000.json" };
    await env.GEO.put("geo/parcels/08/3310/000.json", fc(b.id));
    expect((await parcelGeometry(env, b)).geometry).not.toBeNull();

    const missing = { ...b, id: "08331000000011" };
    expect((await parcelGeometry(env, missing)).note).toMatch(/No geometry/);
  });
});
