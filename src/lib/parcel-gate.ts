/**
 * Parcels on the map without the paid plan: ANON_PARCEL_LIMIT in total per
 * account (account_parcel_views), and per network address and day for
 * visitors without an account (hashes only, deleted with the other counters
 * after 7 days; the map also keeps a total on the device).
 */
import { sha256Hex } from "./hash.js";
import { ANON_PARCEL_LIMIT } from "./ratelimit.js";

/**
 * True if this anonymous visitor may open this parcel: one they opened today
 * already, or a new one while under ANON_PARCEL_LIMIT. Stores only hashes
 * (address hash, and a hash of address + parcel), deleted with the other
 * counters after 7 days.
 */
export async function allowAnonParcel(env: Env, ipHash: string, parcelId: string, now = new Date()): Promise<boolean> {
  const day = now.toISOString().slice(0, 10);
  const seenKey = "pcs:" + (await sha256Hex(ipHash + ":" + parcelId));
  const seen = await env.DB.prepare("SELECT 1 FROM rate_limits WHERE ip_hash = ? AND day = ?").bind(seenKey, day).first();
  if (seen) return true;
  const distinct = await env.DB.prepare(
    "SELECT count FROM rate_limits WHERE ip_hash = ? AND day = ?").bind("pcl:" + ipHash, day).first<{ count: number }>();
  if ((distinct?.count ?? 0) >= ANON_PARCEL_LIMIT) return false;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO rate_limits (ip_hash, day, count) VALUES (?1, ?2, 1)
      ON CONFLICT (ip_hash, day) DO UPDATE SET count = count + 1`).bind("pcl:" + ipHash, day),
    env.DB.prepare("INSERT OR IGNORE INTO rate_limits (ip_hash, day, count) VALUES (?, ?, 1)").bind(seenKey, day),
  ]);
  return true;
}

/** True if this account (no paid plan) may open this parcel: one it opened
 * before, or a new one while under ANON_PARCEL_LIMIT in total. */
export async function allowAccountParcel(env: Env, userId: string, parcelId: string, now = Date.now()): Promise<boolean> {
  const seen = await env.DB.prepare("SELECT 1 FROM account_parcel_views WHERE user_id = ? AND parcel_id = ?")
    .bind(userId, parcelId).first();
  if (seen) return true;
  const n = await env.DB.prepare("SELECT count(*) AS n FROM account_parcel_views WHERE user_id = ?")
    .bind(userId).first<{ n: number }>();
  if ((n?.n ?? 0) >= ANON_PARCEL_LIMIT) return false;
  await env.DB.prepare("INSERT OR IGNORE INTO account_parcel_views (user_id, parcel_id, created_at) VALUES (?, ?, ?)")
    .bind(userId, parcelId, Math.floor(now / 1000)).run();
  return true;
}

