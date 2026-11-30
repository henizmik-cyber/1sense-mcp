import { describe, expect, it } from "vitest";
import {
  MAX_DISTANCE_M,
  bearingDeg,
  mapillaryCandidates,
  nearestStreetImage,
  panoramaxCandidates,
  panoramaxPicture,
  pickNearest,
} from "../src/lib/street-imagery.js";

const LAT = 50.9413, LNG = 6.9583;

function pnx(id: string, lng: number, lat: number, extra: Record<string, unknown> = {}) {
  return {
    id,
    geometry: { coordinates: [lng, lat] },
    properties: { datetime: "2026-07-12T12:54:33+00:00", license: "CC-BY-SA-4.0", "geovisio:status": "ready", ...extra },
    assets: { thumb: { href: `https://pnx.example/${id}/thumb.jpg` } },
    links: [{ rel: "via", href: "https://panoramax.example.org" }],
  };
}

describe("street imagery", () => {
  it("builds Panoramax candidates with the photo page as attribution", () => {
    const c = panoramaxCandidates({ features: [pnx("a", LNG + 0.0003, LAT)] }, LAT, LNG);
    expect(c).toHaveLength(1);
    expect(c[0].page).toBe("https://panoramax.example.org/?focus=pic&pic=a");
    expect(c[0].license_url).toContain("by-sa/4.0");
    expect(c[0].taken).toBe("2026-07-12");
    expect(c[0].distance_m).toBeGreaterThan(15);
    expect(c[0].distance_m).toBeLessThan(30);
  });

  it("drops unknown licences and pictures that are not ready", () => {
    const c = panoramaxCandidates({
      features: [pnx("x", LNG, LAT, { license: "proprietary" }), pnx("y", LNG, LAT, { "geovisio:status": "waiting-for-process" })],
    }, LAT, LNG);
    expect(c).toHaveLength(0);
  });

  it("skips MapComplete close-ups", () => {
    const mc = pnx("mc", LNG, LAT, { "geovisio:producer": "mapcomplete" });
    const viaMc = { ...pnx("mc2", LNG, LAT), links: [{ rel: "via", href: "https://panoramax.mapcomplete.org", instance_name: "mapcomplete" }] };
    expect(panoramaxCandidates({ features: [mc, viaMc] }, LAT, LNG)).toHaveLength(0);
  });

  it("picks the nearest photo within the distance limit, else none", () => {
    const near = panoramaxCandidates({ features: [pnx("far", LNG + 0.01, LAT), pnx("near", LNG + 0.0002, LAT)] }, LAT, LNG);
    expect(pickNearest(near)?.page).toContain("pic=near");
    const far = panoramaxCandidates({ features: [pnx("far", LNG + 0.01, LAT)] }, LAT, LNG);
    expect(far[0].distance_m).toBeGreaterThan(MAX_DISTANCE_M);
    expect(pickNearest(far)).toBeNull();
  });

  it("computes the bearing from camera to target", () => {
    expect(bearingDeg(LAT, LNG, LAT + 0.001, LNG)).toBe(0);
    expect(bearingDeg(LAT, LNG, LAT, LNG + 0.001)).toBe(90);
    expect(bearingDeg(LAT, LNG, LAT - 0.001, LNG)).toBe(180);
    expect(bearingDeg(LAT, LNG, LAT, LNG - 0.001)).toBe(270);
  });

  it("marks 360° pictures and opens them turned towards the target", () => {
    const f = pnx("p360", LNG - 0.0003, LAT, { "view:azimuth": 0, "pers:interior_orientation": { field_of_view: 360 } });
    (f.assets as Record<string, unknown>).sd = { href: "https://pnx.example/p360/sd.jpg" };
    const [c] = panoramaxCandidates({ features: [f] }, LAT, LNG);
    expect(c.kind).toBe("pano");
    expect(c.pano).toBe("https://pnx.example/p360/sd.jpg");
    expect(c.bearing).toBe(90);  // target lies east of the camera
    expect(c.facing).toBe(true);
    expect(c.page).toContain("&xyz=90.00/0.00/30");
  });

  it("prefers a flat photo that looks at the target over a nearer one that looks away", () => {
    // Both cameras west of the target (target bearing 90°).
    const away = pnx("away", LNG - 0.0001, LAT, { "view:azimuth": 270, "pers:interior_orientation": { field_of_view: 70 } });
    const at = pnx("at", LNG - 0.0006, LAT, { "view:azimuth": 85, "pers:interior_orientation": { field_of_view: 70 } });
    const cands = panoramaxCandidates({ features: [away, at] }, LAT, LNG);
    expect(cands.find((c) => c.page.includes("away"))?.facing).toBe(false);
    expect(pickNearest(cands)?.page).toContain("pic=at");
    // Unknown heading ranks between the two.
    const unknown = pnx("unk", LNG - 0.0002, LAT);
    expect(pickNearest(panoramaxCandidates({ features: [away, unknown] }, LAT, LNG))?.page).toContain("pic=unk");
  });

  it("returns a picture with its sequence neighbours for the in-page viewer", () => {
    const COL = "6e702976-580b-419c-8fb3-cf7bd364e6f8";
    const ID = "4b2abe6d-7a3f-4423-9fe5-6ca29b85ba5d";
    const item = {
      ...pnx(ID, LNG - 0.0003, LAT, { "view:azimuth": 0, "pers:interior_orientation": { field_of_view: 360 } }),
      collection: COL,
      assets: { thumb: { href: "https://pnx.example/t.jpg" }, sd: { href: "https://pnx.example/sd.jpg" } },
      links: [
        { rel: "via", href: "https://panoramax.example.org" },
        { rel: "prev", id: "f71f3cfc-011a-4d71-9336-42dae7fd8961" },
        { rel: "next", id: "not-a-uuid" },
      ],
    };
    const r = panoramaxPicture(item, LAT, LNG);
    expect(r?.image.pic).toEqual({ col: COL, id: ID });
    expect(r?.image.view).toBe("https://pnx.example/sd.jpg");
    expect(r?.image.lng).toBeCloseTo(LNG - 0.0003);
    expect(r?.prev).toBe("f71f3cfc-011a-4d71-9336-42dae7fd8961");
    expect(r?.next).toBeNull();  // ids that are not UUIDs are never passed on
    expect(panoramaxPicture({ ...item, properties: { license: "proprietary" } }, LAT, LNG)).toBeNull();
  });

  it("reads Mapillary answers", () => {
    const c = mapillaryCandidates({
      data: [{ id: "123", thumb_1024_url: "https://m.example/t.jpg", captured_at: Date.UTC(2025, 4, 1), geometry: { coordinates: [LNG, LAT] } }],
    }, LAT, LNG);
    expect(c[0].page).toBe("https://www.mapillary.com/app/?pKey=123&focus=photo");
    expect(c[0].taken).toBe("2025-05-01");
  });

  it("asks Mapillary only when a token is configured", async () => {
    const calls: { url: string; auth: string | null }[] = [];
    const fake = (async (url: string, init?: RequestInit) => {
      calls.push({ url, auth: new Headers(init?.headers).get("authorization") });
      const body = url.includes("mapillary")
        ? { data: [{ id: "m1", thumb_1024_url: "https://m.example/t.jpg", geometry: { coordinates: [LNG, LAT] } }] }
        : { features: [pnx("p1", LNG + 0.0004, LAT)] };
      return new Response(JSON.stringify(body));
    }) as unknown as typeof fetch;

    const noToken = await nearestStreetImage(LAT, LNG, {}, fake);
    expect(calls.every((c) => !c.url.includes("mapillary"))).toBe(true);
    expect(noToken.checked).toEqual(["Panoramax"]);
    expect(noToken.image?.source).toBe("Panoramax");

    calls.length = 0;
    const withToken = await nearestStreetImage(LAT, LNG, { mapillaryToken: "TKN" }, fake);
    const m = calls.find((c) => c.url.includes("graph.mapillary.com"));
    expect(m?.auth).toBe("OAuth TKN");
    expect(m?.url).not.toContain("TKN");  // token in the header, never in the URL
    expect(withToken.image?.source).toBe("Mapillary");  // 0 m beats ~28 m
  });

  it("survives a failing catalogue", async () => {
    const broken = (async () => new Response("oops", { status: 502 })) as unknown as typeof fetch;
    const r = await nearestStreetImage(LAT, LNG, {}, broken);
    expect(r.image).toBeNull();
  });
});
