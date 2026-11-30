import { describe, expect, it } from "vitest";
import { MAP_APP_RESOURCE_META, MAP_APP_TOOL_META, MAP_APP_URI, mapAppHtml } from "../src/apps/map-app.js";
import { creditsForLandPrefixes } from "../src/sources-page.js";
import { TOOLS } from "../src/tools/registry.js";

describe("in-chat map view (MCP Apps)", () => {
  it("is declared on search_parcels only", () => {
    expect(TOOLS.filter((t) => t.mapView).map((t) => t.name)).toEqual(["search_parcels"]);
    expect(MAP_APP_URI.startsWith("ui://")).toBe(true);
    expect(MAP_APP_TOOL_META.ui.resourceUri).toBe(MAP_APP_URI);
    expect(MAP_APP_TOOL_META["ui/resourceUri"]).toBe(MAP_APP_URI);
  });

  it("may load nothing but the 1Sense map frame", () => {
    const csp = MAP_APP_RESOURCE_META.ui.csp;
    expect(csp.frameDomains).toEqual(["https://1sensedata.com"]);
    expect(csp.connectDomains).toEqual([]);
    expect(csp.resourceDomains).toEqual([]);
  });

  it("is one self-contained HTML document", () => {
    const html = mapAppHtml();
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html).toContain('<iframe id="map"');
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
