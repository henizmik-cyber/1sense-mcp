import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { handleAccountApi, planFor } from "../src/account-api.js";

const req = (path: string, init: RequestInit = {}) => new Request(`https://1sensedata.com${path}`, init);

describe("account api", () => {
  it("is anonymous without Clerk keys or a token", async () => {
    const r = await handleAccountApi(req("/map/api/me"), env, "/map/api/me");
    expect(await r.json()).toEqual({ ok: true, signed_in: false });
    const s = await handleAccountApi(req("/map/api/saved"), env, "/map/api/saved");
    expect(s.status).toBe(401);
  });

  it("refuses other origins", async () => {
    const r = await handleAccountApi(req("/map/api/saved", { headers: { origin: "https://evil.example" } }), env, "/map/api/saved");
    expect(r.status).toBe(403);
  });

  it("knows the plan from the subscriptions table", async () => {
    await env.DB.prepare("INSERT INTO subscriptions (user_id, status, updated_at) VALUES ('user_a', 'active', 1), ('user_b', 'canceled', 1)").run();
    expect(await planFor(env, "user_a")).toBe("paid");
    expect(await planFor(env, "user_b")).toBe("free");
    expect(await planFor(env, "user_c")).toBe("free");
  });
});
