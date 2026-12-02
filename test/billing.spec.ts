import { env } from "cloudflare:test";
import Stripe from "stripe";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handleBillingApi } from "../src/billing.js";

const SECRET = "whsec_test_secret";
const testEnv = { ...env, STRIPE_SECRET_KEY: "sk_test_dummy", STRIPE_WEBHOOK_SECRET: SECRET } as unknown as Env;

/** Stripe API answers for subscriptions.retrieve (the webhook re-reads the subscription). */
function stripeReturns(sub: Record<string, unknown>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
    new Response(JSON.stringify(sub), { status: 200, headers: { "content-type": "application/json" } }));
}
afterEach(() => { vi.restoreAllMocks(); });

async function signed(ev: unknown) {
  const body = JSON.stringify(ev);
  const header = await new Stripe("sk_test_dummy").webhooks.generateTestHeaderStringAsync({ payload: body, secret: SECRET });
  return post(body, header);
}
const subObj = (id: string, status: string, user = "user_w") => ({
  id, object: "subscription", customer: "cus_1", status, metadata: { user_id: user },
  items: { object: "list", data: [{ id: "si_1", object: "subscription_item", current_period_end: 1800000000 }] },
});
const subEvent = (type: string, sub: Record<string, unknown>, livemode = false) =>
  ({ id: "evt_" + Math.random(), object: "event", type, livemode, data: { object: sub } });

async function post(payload: string, signature: string | null) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (signature) headers["stripe-signature"] = signature;
  return handleBillingApi(new Request("https://1sensedata.com/map/api/stripe/webhook", { method: "POST", headers, body: payload }),
    testEnv, "/map/api/stripe/webhook");
}

describe("stripe webhook", () => {
  const event = {
    id: "evt_1", object: "event", type: "customer.subscription.updated",
    data: { object: { id: "sub_1", object: "subscription", customer: "cus_1", status: "active",
      metadata: { user_id: "user_w" }, items: { data: [{ current_period_end: 1800000000 }] } } },
  };
  const payload = JSON.stringify(event);

  it("rejects unsigned and wrongly signed calls", async () => {
    expect((await post(payload, null)).status).toBe(400);
    expect((await post(payload, "t=1,v1=deadbeef")).status).toBe(400);
  });

  it("stores the subscription state for the user", async () => {
    stripeReturns(subObj("sub_1", "active"));
    const header = await new Stripe("sk_test_dummy").webhooks.generateTestHeaderStringAsync({ payload, secret: SECRET });
    const res = await post(payload, header);
    expect(res.status).toBe(200);
    const row = await env.DB.prepare("SELECT status, stripe_customer_id, current_period_end FROM subscriptions WHERE user_id = 'user_w'").first();
    expect(row).toEqual({ status: "active", stripe_customer_id: "cus_1", current_period_end: 1800000000 });
  });

  it("does not start checkout for anonymous users", async () => {
    const res = await handleBillingApi(new Request("https://1sensedata.com/map/api/billing/checkout", { method: "POST" }),
      { ...testEnv, STRIPE_PRICE_ID: "price_x" } as unknown as Env, "/map/api/billing/checkout");
    expect(res.status).toBe(401);
  });

  it("needs sign-in for the embedded checkout too", async () => {
    const res = await handleBillingApi(new Request("https://1sensedata.com/map/api/billing/checkout", {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ embedded: true }) }),
      { ...testEnv, STRIPE_PRICE_ID: "price_x" } as unknown as Env, "/map/api/billing/checkout");
    expect(res.status).toBe(401);
  });

  it("does not show a plan before billing is configured", async () => {
    const res = await handleBillingApi(new Request("https://1sensedata.com/map/api/billing/plan"),
      { ...env, STRIPE_SECRET_KEY: undefined, STRIPE_PRICE_ID: undefined } as unknown as Env, "/map/api/billing/plan");
    expect(res.status).toBe(503);
  });

  it("stores what Stripe says now, not what a late event says", async () => {
    await env.DB.prepare("INSERT OR REPLACE INTO subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, updated_at) VALUES ('user_late', 'cus_1', 'sub_late', 'canceled', 1)").run();
    stripeReturns(subObj("sub_late", "canceled", "user_late"));
    const res = await signed(subEvent("customer.subscription.updated", subObj("sub_late", "active", "user_late")));
    expect(res.status).toBe(200);
    const row = await env.DB.prepare("SELECT status FROM subscriptions WHERE user_id = 'user_late'").first();
    expect(row).toEqual({ status: "canceled" });
  });

  it("does not let another, ended subscription overwrite an open one", async () => {
    await env.DB.prepare("INSERT OR REPLACE INTO subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, updated_at) VALUES ('user_two', 'cus_1', 'sub_keep', 'active', 1)").run();
    stripeReturns(subObj("sub_other", "canceled", "user_two"));
    await signed(subEvent("customer.subscription.deleted", subObj("sub_other", "canceled", "user_two")));
    const row = await env.DB.prepare("SELECT stripe_subscription_id, status FROM subscriptions WHERE user_id = 'user_two'").first();
    expect(row).toEqual({ stripe_subscription_id: "sub_keep", status: "active" });
  });

  it("ignores live-mode events on a test key", async () => {
    const res = await signed(subEvent("customer.subscription.created", subObj("sub_live", "active", "user_mode"), true));
    expect(await res.text()).toMatch(/ignored/);
    expect(await env.DB.prepare("SELECT 1 FROM subscriptions WHERE user_id = 'user_mode'").first()).toBeNull();
  });
});
