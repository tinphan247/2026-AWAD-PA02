/**
 * Daily spending on one model, read from the `model_calls` table (PA#4).
 * The app-side check is best effort: parallel in-flight calls can pass the
 * check before either call is recorded. The default cap leaves headroom below
 * FIT-AI's 2 USD key limit.
 */

export const DEFAULT_FIT_AI_DAILY_CAP_USD = 1.8;
const MAX_FIT_AI_DAILY_CAP_USD = 2;

/**
 * Parse and validate the optional FIT-AI daily cap.
 * @param {string | undefined} raw
 * @returns {number}
 */
export function parseDailyCapUsd(raw) {
  if (raw === undefined || raw.trim() === '') return DEFAULT_FIT_AI_DAILY_CAP_USD;

  const cap = Number(raw);
  if (!Number.isFinite(cap) || cap < 0 || cap > MAX_FIT_AI_DAILY_CAP_USD) {
    throw new Error('FIT_AI_DAILY_CAP_USD must be a finite number from 0 to 2');
  }
  return cap;
}

/**
 * @param {Date} now
 * @returns {Date} the most recent 00:00 UTC
 */
export function startOfUtcDay(now) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * @param {import('../repo/db.js').Db} db
 * @param {string} model
 * @param {Date} now
 * @returns {Promise<number>} USD spent on `model` since the last reset
 */
export async function spentTodayUsd(db, model, now) {
  const { rows } = await db.query(
    `SELECT COALESCE(SUM(cost_usd), 0)::float8 AS spent
       FROM model_calls
      WHERE model = $1 AND created_at >= $2`,
    [model, startOfUtcDay(now).toISOString()],
  );
  return Number(rows[0]?.spent ?? 0);
}
