/**
 * Account endpoints for the map (same-origin, signed-in):
 *   GET  /map/api/me                       -> { signed_in, plan }
 *   GET  /map/api/saved                    -> { searches: [...], parcels: [...] }
 *   POST /map/api/saved/search  {set_id, name?}   DELETE ?set_id=
 *   POST /map/api/saved/parcel  {parcel_id, note?} DELETE ?parcel_id=
 *   POST /map/api/saved/filter  {name, state}      DELETE ?id=
 * Rows hold the Clerk user id plus what the user saved; nothing else.
 */
import { deleteClerkUser, userIdFrom } from "./lib/auth.js";
import { OPEN_STATUSES, billingConfigured } from "./billing.js";
import { RESULT_SET_ID, RESULT_SET_TTL_DAYS, newResultSetId } from "./lib/result-sets.js";
import { parseParcelId } from "./lib/parcel-id.js";
import { allowAccountParcel } from "./lib/parcel-gate.js";
import { ANON_PARCEL_LIMIT } from "./lib/ratelimit.js";

const KEEP_UNTIL = 4102444800; // 2100-01-01: a saved search's result set does not expire
export const MAX_SAVED = 500;
export const MAX_FILTERS = 50;

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "private, no-store" } });
}
function fail(status: number, code: string, message: string): Response {
  return json({ ok: false, error: { code, message } }, status);
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}

export async function planFor(env: Env, userId: string): Promise<string> {
  const row = await env.DB.prepare("SELECT status, current_period_end FROM subscriptions WHERE user_id = ?")
    .bind(userId).first<{ status: string; current_period_end: number | null }>();
  if (!row) return "free";
  const active = row.status === "active" || row.status === "trialing";
  return active ? "paid" : "free";
}

export async function handleAccountApi(request: Request, env: Env, path: string): Promise<Response> {
  if (!sameOrigin(request)) return fail(403, "forbidden", "Nicht erlaubt.");
  const userId = await userIdFrom(request, env);
  if (path === "/map/api/me" && request.method === "DELETE") {
    if (!userId) return fail(401, "sign_in_required", "Bitte anmelden.");
    // Any subscription that can still bill (also one cancelled for the end of
    // the period, or with a failing payment) keeps the account: without it
    // nobody could reach the portal any more.
    const open = await env.DB.prepare("SELECT status FROM subscriptions WHERE user_id = ?").bind(userId).first<{ status: string }>();
    if (open && OPEN_STATUSES.has(open.status)) {
      return fail(409, "subscription_active",
        "Solange ein Abo besteht, bleibt das Konto bestehen. Kündigen Sie unter „Abo verwalten“; nach dem Ende des Abos lässt sich das Konto löschen.");
    }
    // Our rows first, then the login at Clerk.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM saved_searches WHERE user_id = ?").bind(userId),
      env.DB.prepare("DELETE FROM saved_parcels WHERE user_id = ?").bind(userId),
      env.DB.prepare("DELETE FROM saved_filters WHERE user_id = ?").bind(userId),
      env.DB.prepare("DELETE FROM account_parcel_views WHERE user_id = ?").bind(userId),
      env.DB.prepare("DELETE FROM subscriptions WHERE user_id = ?").bind(userId),
    ]);
    try {
      await deleteClerkUser(env, userId);
    } catch (e) {
      console.error("account: Clerk deletion failed", String(e).slice(0, 160));
      return fail(502, "partial", "Gespeicherte Daten sind gelöscht; das Login konnte nicht entfernt werden. Bitte erneut versuchen.");
    }
    return json({ ok: true });
  }
  // Parcels opened on this device before signing in count for the account too.
  if (path === "/map/api/me/seen" && request.method === "POST") {
    if (!userId) return fail(401, "sign_in_required", "Bitte anmelden.");
    const body = await request.json().catch(() => ({})) as { ids?: unknown };
    const ids = Array.isArray(body.ids) ? body.ids.slice(0, ANON_PARCEL_LIMIT) : [];
    for (const raw of ids) {
      const p = typeof raw === "string" ? parseParcelId(raw) : null;
      if (p && !(await allowAccountParcel(env, userId, p.normalized))) break;
    }
    return json({ ok: true });
  }
  if (path === "/map/api/me") {
    if (!userId) return json({ ok: true, signed_in: false });
    return json({ ok: true, signed_in: true, plan: await planFor(env, userId), billing: billingConfigured(env) });
  }
  if (!userId) return fail(401, "sign_in_required", "Bitte anmelden, um zu speichern.");
  const now = Math.floor(Date.now() / 1000);

  if (path === "/map/api/saved" && request.method === "GET") {
    const [s, p, f] = await env.DB.batch([
      env.DB.prepare(
        `SELECT s.set_id, s.name, s.created_at, r.summary, r.rows FROM saved_searches s
         LEFT JOIN result_sets r ON r.id = s.set_id WHERE s.user_id = ? ORDER BY s.created_at DESC LIMIT ${MAX_SAVED}`,
      ).bind(userId),
      env.DB.prepare(
        `SELECT parcel_id, note, created_at FROM saved_parcels WHERE user_id = ? ORDER BY created_at DESC LIMIT ${MAX_SAVED}`,
      ).bind(userId),
      env.DB.prepare(
        `SELECT id, name, state, created_at FROM saved_filters WHERE user_id = ? ORDER BY created_at DESC LIMIT ${MAX_FILTERS}`,
      ).bind(userId),
    ]);
    const filters = (f.results as { id: string; name: string; state: string; created_at: number }[])
      .map((r) => ({ id: r.id, name: r.name, created_at: r.created_at, state: JSON.parse(r.state) }));
    const searches = (s.results as { set_id: string; name: string | null; created_at: number; summary: string | null; rows: string | null }[])
      .map((r) => ({ set_id: r.set_id, name: r.name, created_at: r.created_at, summary: r.summary,
        count: r.rows ? (JSON.parse(r.rows) as unknown[]).length : 0 }));
    return json({ ok: true, searches, parcels: p.results, filters });
  }

  if (path === "/map/api/saved/search") {
    if (request.method === "POST") {
      const b = await request.json<{ set_id?: string; name?: string }>().catch(() => ({} as { set_id?: string; name?: string }));
      if (!b.set_id || !RESULT_SET_ID.test(b.set_id)) return fail(400, "bad_request", "Unbekanntes Suchergebnis.");
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM saved_searches WHERE user_id = ?").bind(userId).first<{ n: number }>();
      if ((count?.n ?? 0) >= MAX_SAVED) return fail(409, "limit", `Höchstens ${MAX_SAVED} gespeicherte Suchen.`);
      const name = typeof b.name === "string" ? b.name.trim().slice(0, 120) || null : null;
      const res = await env.DB.batch([
        env.DB.prepare("UPDATE result_sets SET expires_at = ? WHERE id = ? AND expires_at >= ?").bind(KEEP_UNTIL, b.set_id, now),
        env.DB.prepare("INSERT OR REPLACE INTO saved_searches (user_id, set_id, name, created_at) VALUES (?, ?, ?, ?)")
          .bind(userId, b.set_id, name, now),
      ]);
      if (!res[0].meta.changes) {
        await env.DB.prepare("DELETE FROM saved_searches WHERE user_id = ? AND set_id = ?").bind(userId, b.set_id).run();
        return fail(404, "not_found", "Dieses Suchergebnis gibt es nicht mehr.");
      }
      return json({ ok: true });
    }
    if (request.method === "DELETE") {
      const setId = new URL(request.url).searchParams.get("set_id") ?? "";
      await env.DB.prepare("DELETE FROM saved_searches WHERE user_id = ? AND set_id = ?").bind(userId, setId).run();
      // Last save gone: the set expires like any other.
      await env.DB.prepare(
        "UPDATE result_sets SET expires_at = ? WHERE id = ? AND NOT EXISTS (SELECT 1 FROM saved_searches WHERE set_id = ?)",
      ).bind(now + RESULT_SET_TTL_DAYS * 86400, setId, setId).run();
      return json({ ok: true });
    }
  }

  if (path === "/map/api/saved/filter") {
    if (request.method === "POST") {
      const b = await request.json<{ name?: string; state?: unknown }>().catch(() => ({} as { name?: string; state?: unknown }));
      const name = typeof b.name === "string" ? b.name.trim().slice(0, 80) : "";
      const state = JSON.stringify(b.state ?? null);
      if (!name || !b.state || typeof b.state !== "object" || state.length > 4000) {
        return fail(400, "bad_request", "Name und Filter fehlen oder sind zu groß.");
      }
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM saved_filters WHERE user_id = ?").bind(userId).first<{ n: number }>();
      if ((count?.n ?? 0) >= MAX_FILTERS) return fail(409, "limit", `Höchstens ${MAX_FILTERS} gespeicherte Filter.`);
      const id = newResultSetId();
      await env.DB.prepare("INSERT INTO saved_filters (user_id, id, name, state, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(userId, id, name, state, now).run();
      return json({ ok: true, id });
    }
    if (request.method === "DELETE") {
      const id = new URL(request.url).searchParams.get("id") ?? "";
      await env.DB.prepare("DELETE FROM saved_filters WHERE user_id = ? AND id = ?").bind(userId, id).run();
      return json({ ok: true });
    }
  }

  if (path === "/map/api/saved/parcel") {
    if (request.method === "POST") {
      const b = await request.json<{ parcel_id?: string; note?: string }>().catch(() => ({} as { parcel_id?: string; note?: string }));
      const parsed = parseParcelId(b.parcel_id ?? "");
      if (!parsed) return fail(400, "bad_request", "Unbekanntes Flurstück.");
      const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM saved_parcels WHERE user_id = ?").bind(userId).first<{ n: number }>();
      if ((count?.n ?? 0) >= MAX_SAVED) return fail(409, "limit", `Höchstens ${MAX_SAVED} gemerkte Flurstücke.`);
      const note = typeof b.note === "string" ? b.note.trim().slice(0, 500) || null : null;
      await env.DB.prepare("INSERT OR REPLACE INTO saved_parcels (user_id, parcel_id, note, created_at) VALUES (?, ?, ?, ?)")
        .bind(userId, parsed.normalized, note, now).run();
      return json({ ok: true });
    }
    if (request.method === "DELETE") {
      const pid = new URL(request.url).searchParams.get("parcel_id") ?? "";
      await env.DB.prepare("DELETE FROM saved_parcels WHERE user_id = ? AND parcel_id = ?").bind(userId, pid).run();
      return json({ ok: true });
    }
  }
  return fail(405, "bad_request", "Nicht unterstützt.");
}
