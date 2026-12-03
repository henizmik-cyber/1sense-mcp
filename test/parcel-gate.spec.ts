import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { allowAccountParcel, allowAnonParcel } from "../src/lib/parcel-gate.js";
import { ANON_PARCEL_LIMIT } from "../src/lib/ratelimit.js";

describe("parcels without an account", () => {
  it("allows a few different parcels per day, then asks for an account", async () => {
    const now = new Date("2026-12-03T10:00:00Z");
    for (let i = 0; i < ANON_PARCEL_LIMIT; i++) {
      expect(await allowAnonParcel(env, "ipA", `0500000000000${i}`, now)).toBe(true);
    }
    expect(await allowAnonParcel(env, "ipA", "05000000000099", now)).toBe(false);
    // Opening one of the first ones again is fine; the refused one stays refused.
    expect(await allowAnonParcel(env, "ipA", "05000000000001", now)).toBe(true);
    expect(await allowAnonParcel(env, "ipA", "05000000000099", now)).toBe(false);
    // Another address, or the next day, starts fresh.
    expect(await allowAnonParcel(env, "ipB", "05000000000099", now)).toBe(true);
    expect(await allowAnonParcel(env, "ipA", "05000000000099", new Date("2026-12-04T10:00:00Z"))).toBe(true);
  });

  it("stores no parcel id in readable form", async () => {
    await allowAnonParcel(env, "ipC", "05000000000777", new Date("2026-12-03T10:00:00Z"));
    const rows = await env.DB.prepare("SELECT ip_hash FROM rate_limits WHERE ip_hash LIKE 'pc%'").all<{ ip_hash: string }>();
    expect(rows.results.some((r) => r.ip_hash.includes("05000000000777"))).toBe(false);
  });

  it("gives an account a total, not a daily budget", async () => {
    for (let i = 0; i < ANON_PARCEL_LIMIT; i++) {
      expect(await allowAccountParcel(env, "user_t", `0500000000010${i}`)).toBe(true);
    }
    expect(await allowAccountParcel(env, "user_t", "05000000000199")).toBe(false);
    expect(await allowAccountParcel(env, "user_t", "05000000000102")).toBe(true);
    // A later day changes nothing.
    expect(await allowAccountParcel(env, "user_t", "05000000000199", Date.parse("2027-01-01"))).toBe(false);
  });
});
