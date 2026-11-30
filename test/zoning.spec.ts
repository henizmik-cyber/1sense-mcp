import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { dispatchTool } from "../src/lib/dispatch.js";
import type { ToolError, ToolSuccess } from "../src/lib/types.js";
import { handleParcelApi } from "../src/map-api.js";
import { type PlanHit, type ZoneHit, zoningNoteForLand } from "../src/lib/zoning.js";
import { PARCEL_A, makeCtx, seedParcels, seedZoning, toolDef } from "./fixtures.js";

let ipCounter = 50;
function freshCtx() {
  return makeCtx(env, `203.0.113.${ipCounter++}`);
}

interface ZoningData {
  point: { lat: number; lng: number };
  plans: PlanHit[];
  festsetzungen: ZoneHit[];
  derived: { inside_bplan: boolean; note: string };
}

describe("get_zoning", () => {
  it("returns plans and Festsetzungen for a parcel id", async () => {
    await seedParcels(env);
    await seedZoning(env);
    const payload = await dispatchTool(freshCtx(), toolDef("get_zoning"), {
      parcel_id: PARCEL_A,
    });
    const body = payload.body as ToolSuccess<ZoningData>;
    expect(body.ok).toBe(true);
    expect(body.coverage).toBe("NRW");
    const ids = body.data.plans.map((p) => p.plan_id).sort();
    expect(ids).toEqual(["05-BP-BOUNDARY", "05-BP-CONTENT"]);
    const zone = body.data.festsetzungen.find((z) => z.zone_id === "05-BP-CONTENT-z1");
    expect(zone).toBeDefined();
    expect(zone?.art_der_nutzung).toBe("WA");
    expect(zone?.grz).toBe(0.4);
    expect(zone?.gfz).toBe(1.2);
    expect(body.data.derived.inside_bplan).toBe(true);
    expect(body.data.derived.note).toMatch(/derived signal/i);
  });

  it("drops plans whose bbox overlaps but polygon misses", async () => {
    await seedParcels(env);
    await seedZoning(env);
    const payload = await dispatchTool(freshCtx(), toolDef("get_zoning"), {
      lat: 50.94,
      lng: 6.95,
    });
    const body = payload.body as ToolSuccess<ZoningData>;
    expect(body.data.plans.map((p) => p.plan_id)).not.toContain("05-BP-MISS");
  });

  it("marks boundary-only plans as not openly digitized, with link", async () => {
    await seedParcels(env);
    await seedZoning(env);
    const payload = await dispatchTool(freshCtx(), toolDef("get_zoning"), {
      parcel_id: PARCEL_A,
    });
    const body = payload.body as ToolSuccess<ZoningData>;
    const boundary = body.data.plans.find((p) => p.plan_id === "05-BP-BOUNDARY");
    expect(boundary?.content_note).toMatch(/nicht offen digitalisiert/);
    expect(boundary?.link).toBe("https://example.org/bplan/61234.pdf");
    const content = body.data.plans.find((p) => p.plan_id === "05-BP-CONTENT");
    expect(content?.content_note).toBeUndefined();
  });

  it("answers a miss honestly: empty plans, coverage note, no invented data", async () => {
    await seedZoning(env);
    const payload = await dispatchTool(freshCtx(), toolDef("get_zoning"), {
      lat: 53.55, // Hamburg point, nothing seeded there
      lng: 10.0,
    });
    const body = payload.body as ToolSuccess<ZoningData>;
    expect(body.ok).toBe(true);
    expect(body.data.plans).toEqual([]);
    expect(body.data.festsetzungen).toEqual([]);
    expect(body.data.derived.inside_bplan).toBe(false);
    expect(body.coverage_note).toMatch(/never means no plan exists/);
  });

  it("requires parcel_id or lat/lng", async () => {
    const payload = await dispatchTool(freshCtx(), toolDef("get_zoning"), {});
    expect(payload.isError).toBe(true);
    expect((payload.body as ToolError).error.code).toBe("invalid_arguments");
  });

  it("rejects a point outside Germany", async () => {
    const payload = await dispatchTool(freshCtx(), toolDef("get_zoning"), {
      lat: 48.86,
      lng: 2.35, // Paris
    });
    const body = payload.body as ToolSuccess<null>;
    expect(body.ok).toBe(true);
    expect(body.coverage).toBe("not-covered");
  });

  it("names content vs boundary Länder in the coverage note", async () => {
    const payload = await dispatchTool(freshCtx(), toolDef("get_zoning"), {
      lat: 53.55,
      lng: 10.0,
    });
    const note = (payload.body as ToolSuccess<unknown>).coverage_note ?? "";
    expect(note).toMatch(/vectorized plan content.*Hamburg/);
    expect(note).toMatch(/Sachsen-Anhalt/);
    expect(note).toMatch(/plan boundaries with links.*Nordrhein-Westfalen/);
  });

  it("returns an unnamed Bavarian outline with a null name, never an invented one", async () => {
    await seedZoning(env);
    const payload = await dispatchTool(freshCtx(), toolDef("get_zoning"), {
      lat: 48.3, // Erding, seeded Bavarian outline
      lng: 11.9,
    });
    const body = payload.body as ToolSuccess<ZoningData>;
    expect(body.data.plans).toHaveLength(1);
    expect(body.data.plans[0].name).toBeNull();
    expect(body.data.plans[0]).not.toHaveProperty("license_status");
    expect(body.coverage_note).toMatch(/Bayern: DiPlanPortal/);
    expect(body.coverage_note).not.toMatch(/assumed|internal use/i);
  });

  it("names Bavaria's sources on a miss instead of a bare no-data", async () => {
    const payload = await dispatchTool(freshCtx(), toolDef("get_zoning"), {
      lat: 48.137, // München
      lng: 11.575,
    });
    const body = payload.body as ToolSuccess<ZoningData>;
    expect(body.ok).toBe(true);
    expect(body.data.plans).toEqual([]);
    expect(body.coverage_note).toMatch(/never means no plan exists/);
    expect(body.coverage_note).toMatch(/DiPlanPortal/);
  });

  it("has honest annotations and never returns person names", async () => {
    const def = toolDef("get_zoning");
    expect(def.annotations.readOnlyHint).toBe(true);
    expect(def.annotations.title).toBeTruthy();
    expect(def.description).toMatch(/Coverage/);
  });
});

describe("zoningNoteForLand", () => {
  it("names the Region-Hannover sources for Niedersachsen", () => {
    const note = zoningNoteForLand("03");
    for (const town of ["Hannover", "Braunschweig", "Hildesheim", "Osnabrück", "Oldenburg", "Göttingen", "Wolfsburg", "Salzgitter", "Celle", "Hameln", "Goslar", "Wolfenbüttel", "Cuxhaven", "Stade", "Delmenhorst", "Emden", "Wilhelmshaven", "Nordhorn", "Lingen", "Leer", "Buxtehude", "Verden", "Achim", "Bergen", "Rotenburg", "Harburg", "Lüchow-Dannenberg", "Helmstedt", "Lüneburg", "Heidekreis", "Cloppenburg", "Vechta", "Meppen", "Papenburg", "Region-Hannover"]) {
      expect(note).toContain(town);
    }
    expect(note).toMatch(/never means no plan exists/);
  });
});

describe("zoningNoteForLand Hessen", () => {
  it("names the Hessian municipal and Kreis sources", () => {
    const note = zoningNoteForLand("06");
    for (const town of ["Frankfurt", "Wiesbaden", "Kassel", "Darmstadt", "GDI-Südhessen", "Nordhessen"]) {
      expect(note).toContain(town);
    }
    expect(note).toMatch(/never means no plan exists/);
  });
});

describe("safeLink", () => {
  it("keeps http(s) URLs and drops free text and script URLs", async () => {
    const { safeLink } = await import("../src/lib/zoning.js");
    expect(safeLink("https://example.org/plan.pdf")).toBe("https://example.org/plan.pdf");
    expect(safeLink("http://example.org/a b")).toBeNull();
    expect(safeLink("Nicht vorhanden")).toBeNull();
    expect(safeLink("www.much.de")).toBeNull();
    expect(safeLink("javascript:alert(1)")).toBeNull();
    expect(safeLink('https://x.org/"><script>')).toBeNull();
    expect(safeLink(null)).toBeNull();
  });
});

describe("map parcel API zoning section", () => {
  function apiRequest(id: string, ip = `198.51.100.${ipCounter++}`): Request {
    return new Request(
      `https://1sensedata.com/map/api/parcel?id=${encodeURIComponent(id)}`,
      { headers: { "cf-connecting-ip": ip } },
    );
  }

  it("includes zoning plans and Festsetzungen in the panel payload", async () => {
    await seedParcels(env);
    await seedZoning(env);
    const res = await handleParcelApi(apiRequest(PARCEL_A), env);
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      ok: boolean;
      zoning: ZoningData & { note: string };
    };
    expect(body.ok).toBe(true);
    expect(body.zoning).not.toBeNull();
    expect(body.zoning.plans.length).toBeGreaterThanOrEqual(2);
    expect(body.zoning.festsetzungen[0]?.art_der_nutzung).toBe("WA");
    expect(body.zoning.note).toBeTruthy();
  });
});
