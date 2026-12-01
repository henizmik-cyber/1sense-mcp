import { env } from "cloudflare:test";
import Stripe from "stripe";
import { describe, expect, it } from "vitest";
import { handleBillingApi } from "../src/billing.js";

const SECRET = "whsec_test_secret";
const testEnv = { ...env, STRIPE_SECRET_KEY: "sk_test_dummy", STRIPE_WEBHOOK_SECRET: SECRET } as unknown as Env;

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
});
