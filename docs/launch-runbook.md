# Launch runbook: accounts and payments go live

As of 2026-12-02. Test mode is fully set up and tested end to end (sign-in, yearly
payment, webhook, subscription row, customer portal). Going live means repeating
the Stripe setup in live mode and switching keys. Everything in the Worker is
configuration; no code changes are needed.

## 1. Benjamin (needs your identity, company data or credentials)

1. **Stripe: verify the business.** Dashboard → "Verify your business" (company
   1Sense Data GmbH, Warschauer Platz 11-13, 10245 Berlin; managing director ID;
   payout bank account). Until this is done there is no live mode.
2. **Stripe: seller VAT ID on invoices.** Settings → Business → Tax details: add the
   USt-IdNr. of 1Sense Data GmbH, so invoices show it (required on German B2B invoices).
3. **Stripe: customer emails (live).** Settings → Customer emails: turn on
   "Successful payments" and "Finalised invoices", so customers get receipts and invoices.
4. **Stripe: notify yourself of new subscriptions** (owner data is unlocked by hand):
   Settings → Personal details → Notifications → "Successful payments" / "New subscriptions".
5. **Stripe Tax (live).** Settings → Tax: accept Stripe Tax for live mode (paid
   per transaction). Claude then runs the commands in section 2.
6. **Live secrets** (after Claude has created the live webhook in section 2):
   ```bash
   cd /Users/benjamin/1sense/1sense-mcp && npx wrangler secret put STRIPE_SECRET_KEY
   ```
   ```bash
   cd /Users/benjamin/1sense/1sense-mcp && npx wrangler secret put STRIPE_WEBHOOK_SECRET
   ```
   Secret key: Developers → API keys (live) → Secret key. Webhook secret: Workbench →
   Webhooks → the live 1sense-map-subscriptions destination → Signing secret.
7. **Clerk production instance.** Clerk dashboard → "Deploy to production" with domain
   1sensedata.com, then add the DNS records Clerk lists (CNAMEs for clerk., accounts.,
   clkmail., clk._domainkey., clk2._domainkey.) in Cloudflare DNS for 1sensedata.com.
   Google/Microsoft sign-in in production needs your own OAuth client IDs; without them,
   start with e-mail sign-in only. Then `wrangler secret put CLERK_SECRET_KEY` with the
   sk_live key. The development instance shows a "Development mode" badge, puts
   `__clerk_db_jwt` in URLs and has low user limits, so it is not for customers.

## 2. Claude (in the live Stripe account, Workbench → Shell)

Same commands that set up test mode; prices are net, Stripe Tax adds 19 % VAT.

```
stripe products create -d name="1Sense Pro" -d tax_code=txcd_10103001
stripe prices create -d product=<prod_live> -d currency=eur -d unit_amount=2300000 -d "recurring[interval]=year" -d tax_behavior=exclusive -d nickname=Jaehrlich
stripe prices create -d product=<prod_live> -d currency=eur -d unit_amount=230000 -d "recurring[interval]=month" -d tax_behavior=exclusive -d nickname=Monatlich
stripe tax settings update -d "head_office[address][line1]=Warschauer Platz 11-13" -d "head_office[address][postal_code]=10245" -d "head_office[address][city]=Berlin" -d "head_office[address][country]=DE" -d "defaults[tax_code]=txcd_10103001" -d "defaults[tax_behavior]=exclusive"
stripe tax registrations create -d country=DE -d "country_options[de][type]=standard" -d "country_options[de][standard][place_of_supply_scheme]=standard" -d active_from=now
stripe billing_portal configurations create (same features as test: invoices, payment method, cancel at period end, name/address/tax ID/email)
stripe webhook_endpoints create -d url=https://1sensedata.com/map/api/stripe/webhook -d "enabled_events[]=checkout.session.completed" -d "enabled_events[]=customer.subscription.created" -d "enabled_events[]=customer.subscription.updated" -d "enabled_events[]=customer.subscription.deleted"
```

Payment methods (Settings → Payment methods, live): cards, SEPA Direct Debit, PayPal,
Klarna, Apple Pay, Google Pay, Link.

Then in `wrangler.jsonc` vars: `STRIPE_PUBLISHABLE_KEY` (pk_live), `STRIPE_PRICE_ID`
(monthly live), `STRIPE_PRICE_ID_YEARLY` (yearly live), `STRIPE_AUTOMATIC_TAX` "1",
`CLERK_PUBLISHABLE_KEY` (pk_live); deploy; one real purchase with a card, then refund it
in the dashboard.

## 3. Order on launch day

1. **Clerk production first (step 7).** Account ids change between the Clerk development
   and production instance; a subscription bought on the development instance would be
   tied to an id that no longer exists. No real payment before Clerk is in production.
2. Stripe steps 1 → 5 (Benjamin), section 2 (Claude), step 6 (Benjamin).
3. Claude: switch the vars, clear the test rows (`DELETE FROM subscriptions` on D1
   `onesense`: they hold sandbox customer ids that do not exist in live mode), deploy.
4. One real purchase with a card, refund it in the dashboard, check the account panel.

**Terms (AGB):** published 2026-12-03 at https://1sensedata.com/agb (text:
`docs/legal/agb.md`, page: `src/agb-page.ts`). Linked in the payment popup, the account
panel and /map/quellen; Checkout shows "Mit der Bestellung gelten unsere AGB. Angebot
nur für Unternehmen." above the pay button. After business verification: enter
https://1sensedata.com/agb as terms URL in Stripe (Settings → Business → Public
details, live mode) and set the var `STRIPE_TERMS_CONSENT` to "1"; buyers then must
tick "Ich akzeptiere die AGB" before paying.

The webhook ignores events from the other Stripe mode (test events never touch live
data), re-reads every subscription from Stripe (late or repeated events cannot undo a
cancellation), and allows one open subscription per account.

## Test mode as configured (sandbox "1Sense", acct_1UhUj0AqHCmNnL74)

- Product 1Sense Pro (prod_ViwdYR2DJl7uyX, tax code txcd_10103001); prices
  price_1UhtqHAqHCmNnL74J3C1uzkd (23,000 EUR/year) and price_1UhtqSAqHCmNnL7416UJJX0r
  (2,300 EUR/month), both tax-exclusive; the old 499 EUR price is unused.
- Stripe Tax: head office Berlin, DE registration active.
- Customer portal configuration bpc_1UiFEjAqHCmNnL74y2zX5cmM (default).
- Payment methods on: cards, SEPA, PayPal, Klarna, Apple Pay, Google Pay, Link, Amazon Pay.
- Webhook we_1UhUlBAqHCmNnL74AFybmHV0 → /map/api/stripe/webhook (deliveries 200).
