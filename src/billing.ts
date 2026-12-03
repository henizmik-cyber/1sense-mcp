/**
 * Paid plan (Stripe), plumbing only: what the plan includes and costs is set
 * in Stripe (STRIPE_PRICE_ID). Signed-in users start Checkout or open the
 * customer portal; Stripe's webhook keeps `subscriptions` current. The
 * ownership-data Early Access stays a separate gate.
 *
 *   GET  /map/api/billing/plan      -> { name, options: [{ interval, amount, currency }] }  (public)
 *   POST /map/api/billing/checkout  -> { url }   (signed in; hosted page)
 *        body {"embedded": true, "interval": "year"|"month"} -> { client_secret }
 *        (embedded page in the map's payment popup; monthly unless "year")
 *   POST /map/api/billing/portal    -> { url }   (signed in, has a customer)
 *   POST /map/api/stripe/webhook    (Stripe-Signature verified)
 */
import Stripe from "stripe";
import { SITE_ORIGIN, emailOf, userIdFrom } from "./lib/auth.js";

interface BillingEnv {
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  /** Monthly price. */
  STRIPE_PRICE_ID?: string;
  /** Yearly price (optional); offered next to the monthly one. */
  STRIPE_PRICE_ID_YEARLY?: string;
  STRIPE_PUBLISHABLE_KEY?: string;
  /** "1" once Stripe Tax is set up in this Stripe mode (head office,
   * registrations, prices with tax_behavior): Checkout then adds VAT. */
  STRIPE_AUTOMATIC_TAX?: string;
  /** "1" once the AGB URL is set in Stripe (Settings → Public details; needs a
   * verified business): buyers must tick "I accept the terms" before paying. */
  STRIPE_TERMS_CONSENT?: string;
}

const AGB_URL = `${SITE_ORIGIN}/agb`;

type Interval = "month" | "year";

/** Stripe statuses of a subscription that still exists and may bill. */
export const OPEN_STATUSES = new Set(["active", "trialing", "past_due", "unpaid", "incomplete", "paused"]);

function keyIsLive(env: unknown): boolean {
  const k = (env as BillingEnv).STRIPE_SECRET_KEY ?? "";
  return k.startsWith("sk_live_") || k.startsWith("rk_live_");
}
function priceFor(env: unknown, interval: Interval): string {
  const e = env as BillingEnv;
  return (interval === "year" && e.STRIPE_PRICE_ID_YEARLY) || (e.STRIPE_PRICE_ID as string);
}

interface PlanOption {
  interval: string | null; interval_count: number; amount: number | null; currency: string;
  /** "exclusive": VAT is added on top (shown as "zzgl. USt."). */
  tax_behavior: string | null;
}
interface PlanInfo { name: string; options: PlanOption[] }
let planCache: { at: number; price: string; plan: PlanInfo } | null = null;
const PLAN_TTL_MS = 10 * 60 * 1000;

/** What the plan costs per billing option, read from Stripe (cached per
 * isolate for 10 min). Yearly first when there is one. */
async function planInfo(env: unknown): Promise<PlanInfo> {
  const e = env as BillingEnv;
  const ids = [e.STRIPE_PRICE_ID_YEARLY, e.STRIPE_PRICE_ID].filter((x): x is string => Boolean(x));
  const key = ids.join(",");
  if (planCache && planCache.price === key && Date.now() - planCache.at < PLAN_TTL_MS) return planCache.plan;
  const stripe = stripeFor(env);
  const prices = await Promise.all(ids.map((id) => stripe.prices.retrieve(id, { expand: ["product"] })));
  const product = prices[0].product as Stripe.Product | string;
  const plan: PlanInfo = {
    name: typeof product === "string" ? "1Sense" : product.name,
    options: prices.map((price) => ({
      interval: price.recurring?.interval ?? null,
      interval_count: price.recurring?.interval_count ?? 1,
      amount: price.unit_amount,
      currency: price.currency,
      tax_behavior: price.tax_behavior ?? null,
    })),
  };
  planCache = { at: Date.now(), price: key, plan };
  return plan;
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
  if (path === "/map/api/billing/plan" && request.method === "GET") {
    if (!billingConfigured(env)) return fail(503, "not_configured", "Bezahlung ist noch nicht eingerichtet.");
    try {
      return json({ ok: true, plan: await planInfo(env) });
    } catch {
      return fail(502, "stripe_unavailable", "Preis gerade nicht abrufbar.");
    }
  }
  if (request.method !== "POST") return fail(405, "bad_request", "Nicht unterstützt.");
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return fail(403, "forbidden", "Nicht erlaubt.");
  if (!billingConfigured(env)) return fail(503, "not_configured", "Bezahlung ist noch nicht eingerichtet.");
  const userId = await userIdFrom(request, env);
  if (!userId) return fail(401, "sign_in_required", "Bitte anmelden.");
  const sub = await env.DB.prepare("SELECT stripe_customer_id, status FROM subscriptions WHERE user_id = ?")
    .bind(userId).first<{ stripe_customer_id: string | null; status: string }>();
  const stripe = stripeFor(env);

  try {
    return await billingAction(request, env, path, userId, sub, stripe);
  } catch (err) {
    console.error("billing: Stripe call failed", String(err).slice(0, 200));
    return fail(502, "stripe_unavailable", "Stripe ist gerade nicht erreichbar. Bitte in einer Minute erneut versuchen.");
  }
}

async function billingAction(request: Request, env: Env, path: string, userId: string,
  sub: { stripe_customer_id: string | null; status: string } | null, stripe: Stripe): Promise<Response> {
  if (path === "/map/api/billing/checkout") {
    // One subscription per account: also when the last one is still open
    // (payment pending or failing), and also if our row lags behind Stripe.
    const already = () => fail(409, "already_subscribed", "Für dieses Konto gibt es bereits ein Abo – „Abo verwalten“ öffnet das Kundenportal.");
    if (sub && OPEN_STATUSES.has(sub.status)) return already();
    if (sub?.stripe_customer_id) {
      const open = await stripe.subscriptions.list({ customer: sub.stripe_customer_id, status: "all", limit: 20 });
      if (open.data.some((x) => OPEN_STATUSES.has(x.status))) return already();
    }
    const body = await request.json().catch(() => ({})) as { embedded?: unknown; interval?: unknown; lang?: unknown };
    const embedded = body?.embedded === true;
    const interval: Interval = body?.interval === "year" ? "year" : "month";
    const e = env as unknown as BillingEnv;
    const customer = sub?.stripe_customer_id ?? null;
    const email = customer ? null : await emailOf(env, userId);
    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: priceFor(env, interval), quantity: 1 }],
      client_reference_id: userId,
      ...(customer
        ? { customer, customer_update: { address: "auto" as const, name: "auto" as const } }
        : email ? { customer_email: email } : {}),
      subscription_data: { metadata: { user_id: userId } },
      // B2B invoices: company name and address, VAT ID where the buyer has one.
      billing_address_collection: "required",
      tax_id_collection: { enabled: true },
      automatic_tax: { enabled: e.STRIPE_AUTOMATIC_TAX === "1" },
      allow_promotion_codes: true,
      locale: body?.lang === "en" ? "en" : "de",
      // Terms: a required checkbox where Stripe knows the AGB URL, else a line
      // with the link right above the pay button.
      ...(e.STRIPE_TERMS_CONSENT === "1"
        ? {
            consent_collection: { terms_of_service: "required" as const },
            custom_text: { terms_of_service_acceptance: { message: body?.lang === "en"
              ? `I accept the [terms](${AGB_URL}) (German) of 1Sense Data GmbH and order as a business.`
              : `Ich akzeptiere die [AGB](${AGB_URL}) der 1Sense Data GmbH und bestelle als Unternehmer.` } },
          }
        : { custom_text: { submit: { message: body?.lang === "en"
            ? `Our [terms](${AGB_URL}) (German) apply to this order. For businesses only.`
            : `Mit der Bestellung gelten unsere [AGB](${AGB_URL}). Angebot nur für Unternehmen.` } } }),
      ...(embedded
        ? {
            // Payment form inside the map's popup; redirect-based methods come
            // back to the map, cards finish in place (onComplete).
            ui_mode: "embedded_page" as const,
            redirect_on_completion: "if_required" as const,
            return_url: `${SITE_ORIGIN}/map?billing=ok`,
          }
        : {
            success_url: `${SITE_ORIGIN}/map?billing=ok`,
            cancel_url: `${SITE_ORIGIN}/map?billing=cancel`,
          }),
    });
    return embedded ? json({ ok: true, client_secret: session.client_secret }) : json({ ok: true, url: session.url });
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
  // An event about another subscription must not overwrite one that is still
  // open (e.g. a second checkout that was cancelled).
  const cur = await env.DB.prepare("SELECT stripe_subscription_id, status FROM subscriptions WHERE user_id = ?")
    .bind(userId).first<{ stripe_subscription_id: string | null; status: string }>();
  if (cur?.stripe_subscription_id && cur.stripe_subscription_id !== s.id && OPEN_STATUSES.has(cur.status) &&
      !OPEN_STATUSES.has(s.status)) return;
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
    event = await stripe.webhooks.constructEventAsync(payload, signature, e.STRIPE_WEBHOOK_SECRET.trim(), undefined,
      Stripe.createSubtleCryptoProvider());
  } catch {
    return new Response("invalid signature", { status: 400 });
  }
  // Test events never touch a live setup and vice versa.
  if (Boolean(event.livemode) !== keyIsLive(env)) return new Response("ignored: other mode");
  if (event.type === "checkout.session.completed") {
    const s = event.data.object as Stripe.Checkout.Session;
    if (s.mode === "subscription" && s.client_reference_id && s.subscription) {
      const sub = await stripe.subscriptions.retrieve(typeof s.subscription === "string" ? s.subscription : s.subscription.id);
      await saveSubscription(env, s.client_reference_id, sub);
    }
  } else if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted" ||
             event.type === "customer.subscription.created") {
    // Events can arrive late or out of order (Stripe retries for days), so
    // store the subscription as it is now, not as the event describes it.
    const evSub = event.data.object as Stripe.Subscription;
    const userId = evSub.metadata?.user_id;
    if (userId) await saveSubscription(env, userId, await stripe.subscriptions.retrieve(evSub.id));
  }
  return new Response("ok");
}
