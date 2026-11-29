import { type Envelope, type ToolContext, err, ok } from "../lib/types.js";
import {
  COVERED_NOTE,
  coverageForLandPrefix,
  coverageNoteForLandPrefix,
  coverageStatusForLand,
} from "../lib/coverage.js";
import { GERMANY_BBOX, inBbox } from "../lib/geo.js";
import { inBavaria } from "../lib/bavaria.js";
import { parseParcelId } from "../lib/parcel-id.js";
import { dbForLand } from "../lib/shards.js";
import {
  ZONING_CONTENT_LANDS,
  zoningAtPoint,
  zoningCoverageNote,
  zoningNoteForLand,
} from "../lib/zoning.js";

export interface GetZoningArgs {
  parcel_id?: string;
  lat?: number;
  lng?: number;
}

export async function getZoning(
  ctx: ToolContext,
  args: GetZoningArgs,
): Promise<Envelope<unknown>> {
  let point: { lat: number; lng: number } | null = null;
  let landPrefix: string | null = null;

  if (args.parcel_id) {
    const parsed = parseParcelId(args.parcel_id);
    if (!parsed) {
      return err(
        "invalid_arguments",
        `Could not parse "${args.parcel_id}" as a Flurstückskennzeichen.`,
      );
    }
    landPrefix = parsed.land;
    const coverage = coverageForLandPrefix(parsed.land);
    const db = dbForLand(ctx.env, parsed.land);
    if (coverage === "not-available" || coverage === "not-covered" || !db) {
      // No parcels for this Land: zoning data may still exist — fall through
      // only when the caller gave coordinates; with just an id there is no
      // point to test against.
      return ok(
        coverage,
        null,
        `${coverageNoteForLandPrefix(parsed.land)} ${zoningNoteForLand(parsed.land)}`,
      );
    }
    const row = await db
      .prepare("SELECT centroid_lat, centroid_lng FROM parcels WHERE id = ?")
      .bind(parsed.normalized)
      .first<{ centroid_lat: number | null; centroid_lng: number | null }>();
    if (!row || row.centroid_lat === null || row.centroid_lng === null) {
      return err(
        "no_data",
        `No parcel with id ${parsed.normalized} in the ingested data — pass lat/lng instead, or check the id. ${COVERED_NOTE}`,
      );
    }
    point = { lat: row.centroid_lat, lng: row.centroid_lng };
  } else if (args.lat !== undefined && args.lng !== undefined) {
    point = { lat: args.lat, lng: args.lng };
    if (!inBbox({ lat: point.lat, lng: point.lng }, GERMANY_BBOX)) {
      return ok(
        "not-covered",
        null,
        `The point (${point.lat}, ${point.lng}) lies outside Germany. ${zoningCoverageNote()}`,
      );
    }
  } else {
    return err(
      "invalid_arguments",
      "Provide either `parcel_id` or both `lat` and `lng` (WGS84).",
    );
  }

  const result = await zoningAtPoint(ctx.env, point);

  if (result.plans.length === 0) {
    // Honest miss: name what IS loaded, and what a miss means where the
    // point's Land has (or lacks) data.
    const note = landPrefix
      ? zoningNoteForLand(landPrefix)
      : inBavaria(point)
        ? zoningNoteForLand("09")
        : zoningCoverageNote();
    return ok(
      landPrefix ? coverageStatusForLand(landPrefix) : "DE",
      {
        point,
        plans: [],
        festsetzungen: [],
        derived: result.derived,
      },
      note,
    );
  }

  const land = landPrefix ?? result.plans[0].land;
  const hasContentLand = land in ZONING_CONTENT_LANDS;
  const notes = [zoningNoteForLand(land)];
  if (!hasContentLand || result.festsetzungen.length === 0) {
    notes.push(
      "No vectorized Festsetzungen at this point — where a plan is listed with level \"boundary\", its content exists only as the linked document/scan.",
    );
  }

  return ok(
    coverageStatusForLand(land),
    {
      point,
      plans: result.plans,
      festsetzungen: result.festsetzungen,
      derived: result.derived,
    },
    notes.join(" "),
  );
}
