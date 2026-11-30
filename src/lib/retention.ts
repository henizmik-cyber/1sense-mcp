/**
 * Data retention (stated in the privacy policy), run daily by the Worker's
 * cron trigger:
 *   rate-limit counters (hashed address per day)  → deleted after 7 days
 *   tool-call log (tool, args hash, country)       → deleted after 90 days
 *   search result sets                             → deleted once expired (90 days)
 * Deletes run in small batches so no single statement is large.
 */
export const RATE_LIMIT_RETENTION_DAYS = 7;
export const CALL_LOG_RETENTION_DAYS = 90;
const BATCH = 5000;
const MAX_BATCHES = 200;

async function deleteInBatches(db: D1Database, sql: string, bind: (string | number)[]): Promise<number> {
  let total = 0;
  for (let i = 0; i < MAX_BATCHES; i++) {
    const r = await db.prepare(sql).bind(...bind, BATCH).run();
    const n = r.meta?.changes ?? 0;
    total += n;
    if (n < BATCH) break;
  }
  return total;
}

export async function runRetention(db: D1Database, now = new Date()): Promise<Record<string, number>> {
  const day = (d: number) => new Date(now.getTime() - d * 86400_000).toISOString();
  const rateLimits = await deleteInBatches(db,
    "DELETE FROM rate_limits WHERE rowid IN (SELECT rowid FROM rate_limits WHERE day < ? LIMIT ?)",
    [day(RATE_LIMIT_RETENTION_DAYS).slice(0, 10)]);
  const callLog = await deleteInBatches(db,
    "DELETE FROM request_log WHERE id IN (SELECT id FROM request_log WHERE ts < ? LIMIT ?)",
    [day(CALL_LOG_RETENTION_DAYS)]);
  const resultSets = await deleteInBatches(db,
    "DELETE FROM result_sets WHERE id IN (SELECT id FROM result_sets WHERE expires_at < ? LIMIT ?)",
    [Math.floor(now.getTime() / 1000)]);
  return { rate_limits: rateLimits, request_log: callLog, result_sets: resultSets };
}
