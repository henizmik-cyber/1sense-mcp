/**
 * Paid plan (Stripe), plumbing only: what the plan includes and costs is set
 * in Stripe (STRIPE_PRICE_ID). Signed-in users start Checkout or open the
 * customer portal; Stripe's webhook keeps `subscriptions` current. The
 * ownership-data Early Access stays a separate gate.
 *
 *   POST /map/api/billing/checkout  -> { url }   (signed in)
 *   POST /map/api/billing/portal    -> { url }   (signed in, has a customer)
 *   POST /map/api/stripe/webhook    (Stripe-Signature verified)
 */
import Stripe from "stripe";
import { SITE_ORIGIN, userIdFrom } from "./lib/auth.js";

interface BillingEnv {
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_ID?: string;
}

export function billingConfigured(env: unknown): boolean {
  const e = env as BillingEnv;
  return Boolean(e.STRIPE_SECRET_KEY && e.STRIPE_PRICE_ID);
}

function stripeFor(env: unknown): Stripe {
  return new Stripe((env as BillingEnv).STRIPE_SECRET_KEY as string, {
    httpClient: Stripe.createFetchHttpClient(),
  });
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
}
function fail(status: number, code: string, message: string): Response {
  return json({ ok: false, error: { code, message } }, status);
}

export async function handleBillingApi(request: Request, env: Env, path: string): Promise<Response> {
  if (path === "/map/api/stripe/webhook") return handleWebhook(request, env);
  if (request.method !== "POST") return fail(405, "bad_request", "Nicht unterstützt.");
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return fail(403, "forbidden", "Nicht erlaubt.");
  if (!billingConfigured(env)) return fail(503, "not_configured", "Bezahlung ist noch nicht eingerichtet.");
  const userId = await userIdFrom(request, env);
  if (!userId) return fail(401, "sign_in_required", "Bitte anmelden.");
  const sub = await env.DB.prepare("SELECT stripe_customer_id, status FROM subscriptions WHERE user_id = ?")
    .bind(userId).first<{ stripe_customer_id: string | null; status: string }>();
  const stripe = stripeFor(env);

  if (path === "/map/api/billing/checkout") {
    if (sub && (sub.status === "active" || sub.status === "trialing")) {
      return fail(409, "already_subscribed", "Das Abo ist bereits aktiv – „Abo verwalten“ öffnet das Kundenportal.");
    }
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: (env as unknown as BillingEnv).STRIPE_PRICE_ID as string, quantity: 1 }],
      client_reference_id: userId,
      ...(sub?.stripe_customer_id ? { customer: sub.stripe_customer_id } : {}),
      subscription_data: { metadata: { user_id: userId } },
      success_url: `${SITE_ORIGIN}/map?billing=ok`,
      cancel_url: `${SITE_ORIGIN}/map?billing=cancel`,
    });
    return json({ ok: true, url: session.url });
  }
  if (path === "/map/api/billing/portal") {
    if (!sub?.stripe_customer_id) return fail(404, "no_customer", "Noch kein Abo vorhanden.");
    const portal = await stripe.billingPortal.sessions.create({
      customer: sub.stripe_customer_id,
      return_url: `${SITE_ORIGIN}/map`,
    });
    return json({ ok: true, url: portal.url });
  }
  return fail(404, "not_found", "Unbekannt.");
}

async function saveSubscription(env: Env, userId: string, s: Stripe.Subscription): Promise<void> {
  const item = s.items?.data?.[0] as (Stripe.SubscriptionItem & { current_period_end?: number }) | undefined;
  const periodEnd = item?.current_period_end ?? null;
  await env.DB.prepare(
    `INSERT INTO subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (user_id) DO UPDATE SET stripe_customer_id = excluded.stripe_customer_id,
       stripe_subscription_id = excluded.stripe_subscription_id, status = excluded.status,
       current_period_end = excluded.current_period_end, updated_at = excluded.updated_at`,
  ).bind(userId, typeof s.customer === "string" ? s.customer : s.customer.id, s.id, s.status, periodEnd,
    Math.floor(Date.now() / 1000)).run();
}

async function handleWebhook(request: Request, env: Env): Promise<Response> {
  const e = env as unknown as BillingEnv;
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!e.STRIPE_SECRET_KEY || !e.STRIPE_WEBHOOK_SECRET) return new Response("not configured", { status: 503 });
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response("missing signature", { status: 400 });
  const payload = await request.text();
  const stripe = stripeFor(env);
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(payload, signature, e.STRIPE_WEBHOOK_SECRET, undefined,
      Stripe.createSubtleCryptoProvider());
  } catch {
    return new Response("invalid signature", { status: 400 });
  }
  if (event.type === "checkout.session.completed") {
    const s = event.data.object as Stripe.Checkout.Session;
    if (s.mode === "subscription" && s.client_reference_id && s.subscription) {
      const sub = await stripe.subscriptions.retrieve(typeof s.subscription === "string" ? s.subscription : s.subscription.id);
      await saveSubscription(env, s.client_reference_id, sub);
    }
  } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted" ||
             event.type === "customer.subscription.created") {
    const sub = event.data.object as Stripe.Subscription;
    const userId = sub.metadata?.user_id;
    if (userId) await saveSubscription(env, userId, sub);
  }
  return new Response("ok");
}
