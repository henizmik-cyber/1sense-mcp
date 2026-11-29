import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { INGESTED_LANDS } from "../src/lib/coverage.js";
import { searchKeys } from "../src/lib/places.js";
import { getParcel, searchParcels } from "../src/tools/parcels.js";
import { makeCtx } from "./fixtures.js";

/** Niedersachsen parcel with a suffixed Gemeinde name (DB_NORTH shard). */
const HANNOVER_PARCEL = "03123400100007";
/** Rheinland-Pfalz parcel whose source carries only the Gemarkung number. */
const RP_PARCEL = "07456700200011";

describe("place-name lookups", () => {
  beforeAll(async () => {
    INGESTED_LANDS.add("03");
    INGESTED_LANDS.add("07");
    await env.DB_NORTH.prepare(
      `INSERT OR IGNORE INTO parcels (id, land, gemarkung_nr, gemarkung_name, flur, zaehler, nenner,
        municipality, kreis, area_m2, centroid_lat, centroid_lng, minx, miny, maxx, maxy, geometry_key)
       VALUES ('${HANNOVER_PARCEL}', '03', '1234', 'Linden', '001', '00007', NULL,
        'Hannover, Landeshauptstadt', 'Region Hannover', 800, 52.37, 9.73, NULL, NULL, NULL, NULL, NULL)`,
    ).run();
    await env.DB_WEST.prepare(
      `INSERT OR IGNORE INTO parcels (id, land, gemarkung_nr, gemarkung_name, flur, zaehler, nenner,
        municipality, kreis, area_m2, centroid_lat, centroid_lng, minx, miny, maxx, maxy, geometry_key)
       VALUES ('${RP_PARCEL}', '07', '4567', NULL, '002', '00011', NULL,
        'Mainz', 'Mainz', 500, 49.99, 8.27, NULL, NULL, NULL, NULL, NULL)`,
    ).run();
    for (const k of searchKeys("Hannover, Landeshauptstadt")) {
      await env.DB.prepare(
        "INSERT OR IGNORE INTO municipalities (land, name, search_key) VALUES ('03', 'Hannover, Landeshauptstadt', ?)",
      ).bind(k).run();
    }
    await env.DB.prepare(
      "INSERT OR IGNORE INTO gemarkungen (land, gemarkung_nr, name) VALUES ('07', '4567', 'Mainz-Altstadt')",
    ).run();
  });

  it("derives suffix-free search keys", () => {
    expect(searchKeys("Halle (Saale), Stadt")).toEqual([
      "halle (saale), stadt",
      "halle (saale)",
      "halle",
    ]);
  });

  it("finds a suffixed Gemeinde by its plain name", async () => {
    const res = await searchParcels(makeCtx(env), { city: "Hannover" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      const ids = (res.data as { parcels: { id: string }[] }).parcels.map((p) => p.id);
      expect(ids).toContain(HANNOVER_PARCEL);
    }
  });

  it("fills a missing Gemarkung name from the lookup table", async () => {
    const res = await getParcel(makeCtx(env), { parcel_id: RP_PARCEL });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect((res.data as { gemarkung: string }).gemarkung).toBe("Mainz-Altstadt");
    }
    const s = await searchParcels(makeCtx(env), { city: "Mainz" });
    if (s.ok) {
      const p = (s.data as { parcels: { id: string; gemarkung: string }[] }).parcels.find(
        (x) => x.id === RP_PARCEL,
      );
      expect(p?.gemarkung).toBe("Mainz-Altstadt");
    }
  });
});
