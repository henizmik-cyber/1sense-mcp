import { describe, expect, it } from "vitest";
import { MAP_APP_RESOURCE_META, MAP_APP_TOOL_META, MAP_APP_URI, MAP_VIEW_META_KEY, mapAppHtml, mapViewData } from "../src/apps/map-app.js";
import { creditsForLandPrefixes } from "../src/sources-page.js";
import { TOOLS } from "../src/tools/registry.js";

describe("in-chat map view (MCP Apps)", () => {
  it("is declared on search_parcels only", () => {
    expect(TOOLS.filter((t) => t.mapView).map((t) => t.name)).toEqual(["search_parcels"]);
    expect(MAP_APP_URI).toMatch(/^ui:\/\/1sense\/map-[0-9a-f]{8}\.html$/);
    expect(MAP_APP_TOOL_META.ui.resourceUri).toBe(MAP_APP_URI);
    expect(MAP_APP_TOOL_META["ui/resourceUri"]).toBe(MAP_APP_URI);
  });

  it("declares exactly the origins the map needs, and no frames", () => {
    const csp = MAP_APP_RESOURCE_META.ui.csp as Record<string, string[]>;
    expect(csp.frameDomains).toBeUndefined();
    expect(csp.connectDomains.sort()).toEqual(["https://1sensedata.com", "https://tiles.openfreemap.org", "https://unpkg.com"]);
    expect(csp.resourceDomains.sort()).toEqual(["https://tiles.openfreemap.org", "https://unpkg.com"]);
  });

  it("keeps view data out of the model's channel", () => {
    expect(MAP_VIEW_META_KEY).toMatch(/^[a-z0-9.]+\/[a-z-]+$/);
  });

  it("gives the view a compact payload", () => {
    const body = { ok: true, coverage_note: "c", data: { count: 1, map_url: "https://1sensedata.com/map?s=AAAAAAAAAA", credits: [],
      siting_sources: { grid_capacity: "x".repeat(5000) },
      parcels: [{ id: "05", size_m2: 1, municipality: "Köln", gemarkung: "G", flur: "1", asset_class: "commercial", brw_eur_m2: 1,
        est_land_value_eur: 1, buildings: { count: 2 }, siting: { substations: { nearest_km: { "110kv": 0.4 } } },
        centroid: { lat: 1, lng: 2 }, map_link: "https://1sensedata.com/map?p=05" }] } };
    const v = mapViewData(body) as { data: { parcels: Record<string, unknown>[]; tiles: string } };
    expect(v.data.parcels[0]).toMatchObject({ id: "05", bldg_count: 2, sub110_km: 0.4 });
    expect(v.data.tiles).toMatch(/^parcels_v\d+\.pmtiles$/);
    expect(JSON.stringify(v).length).toBeLessThan(800);
  });

  it("is one self-contained HTML document", () => {
    const html = mapAppHtml();
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<div id="map">');
    expect(html).toContain("In voller Karte </span>öffnen");
    // No external scripts or styles: everything inline.
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toMatch(/<link[^>]+stylesheet/);
    // The inlined bundle cannot close its own script tag early.
    expect(html.match(/<\/script>/g)?.length).toBe(1);
  });

  it("credits exactly the Länder in a result", () => {
    const c = creditsForLandPrefixes(["05", "10"]);
    expect(c.map((x) => x.land)).toEqual(["Nordrhein-Westfalen", "Saarland"]);
    expect(c.every((x) => x.credit && x.license_url.startsWith("https://"))).toBe(true);
    expect(creditsForLandPrefixes(["09"]).map((x) => x.land)).toEqual(["Bayern"]);
  });
});
