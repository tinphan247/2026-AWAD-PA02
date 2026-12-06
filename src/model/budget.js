/**
 * Daily spending on one model, read from the `model_calls` table (PA#4).
 *
 * FIT-AI budgets are per key and per day, reset at 07:00 Vietnam time, which
 * is 00:00 UTC. The worker sums what it has already spent since that reset
 * before it calls the model, so the limit holds across restarts.
 */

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
