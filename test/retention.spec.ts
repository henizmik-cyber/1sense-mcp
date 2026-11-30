import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { runRetention } from "../src/lib/retention.js";

describe("retention", () => {
  it("deletes rate-limit counters after 7 days, call log after 90, expired result sets", async () => {
    const now = new Date("2026-11-30T03:00:00Z");
    const db = env.DB;
    await db.batch([
      db.prepare("INSERT INTO rate_limits (ip_hash, day, count) VALUES ('a', '2026-11-22', 3)"),   // 8 days: gone
      db.prepare("INSERT INTO rate_limits (ip_hash, day, count) VALUES ('b', '2026-11-24', 3)"),   // 6 days: kept
      db.prepare("INSERT INTO request_log (ts, tool, args_hash, country, locked_hit) VALUES ('2026-08-31T00:00:00Z', 't', 'h', 'DE', 0)"), // 91 days
      db.prepare("INSERT INTO request_log (ts, tool, args_hash, country, locked_hit) VALUES ('2026-09-02T00:00:00Z', 't', 'h', 'DE', 0)"), // 89 days
      db.prepare("INSERT INTO result_sets (id, created_at, expires_at, source, criteria, summary, rows) VALUES ('OLDOLDOLD1', 1, 2, 't', '{}', 's', '[]')"),
      db.prepare("INSERT INTO result_sets (id, created_at, expires_at, source, criteria, summary, rows) VALUES ('NEWNEWNEW1', 1, 4102444800, 't', '{}', 's', '[]')"),
    ]);
    const n = await runRetention(db, now);
    expect(n).toEqual({ rate_limits: 1, request_log: 1, result_sets: 1 });
    const left = await db.prepare(
      "SELECT (SELECT group_concat(ip_hash) FROM rate_limits) r, (SELECT COUNT(*) FROM request_log) l, (SELECT group_concat(id) FROM result_sets) s",
    ).first<{ r: string; l: number; s: string }>();
    expect(left).toEqual({ r: "b", l: 1, s: "NEWNEWNEW1" });
  });
});
