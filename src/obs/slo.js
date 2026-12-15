/**
 * SLO evaluator & alerting (PA5_PLAN.md G4).
 * Window: 15 minutes; Target: >= 95% of submissions observed for >= 60s
 * reach `judged` within 60s. Insufficient data does not fire false alerts.
 */

export const SLO_NAME = 'judge_e2e_60s_95pct_15m';

/**
 * Pure read-only SLO computation (no DB writes, logs, or webhooks).
 * Safe for read-only GET /ops/dashboard and GET /ops/api/slo endpoints.
 *
 * @param {import('../repo/db.js').Queryable} db
 * @param {{
 *   now?: () => Date,
 *   windowMinutes?: number,
 *   targetSeconds?: number,
 *   threshold?: number,
 * }} [options]
 */
export async function computeJudgeSlo(
  db,
  { now = () => new Date(), windowMinutes = 15, targetSeconds = 60, threshold = 0.95 } = {},
) {
  const current = now();
  const currentIso = current.toISOString();
  const windowStart = new Date(current.getTime() - windowMinutes * 60_000).toISOString();
  const eligibleCutoff = new Date(current.getTime() - targetSeconds * 1_000).toISOString();

  const { rows } = await db.query(
    `SELECT id, status, created_at, judged_at
       FROM submissions
      WHERE created_at >= $1::timestamptz
        AND created_at <= $2::timestamptz
      ORDER BY id DESC`,
    [windowStart, eligibleCutoff],
  );

  const eligibleCount = rows.length;
  if (eligibleCount === 0) {
    return {
      sloName: SLO_NAME,
      status: /** @type {'insufficient_data'} */ ('insufficient_data'),
      sliRatio: null,
      thresholdRatio: threshold,
      eligibleCount: 0,
      goodCount: 0,
      badCount: 0,
      badIds: /** @type {number[]} */ ([]),
      windowStart,
      windowEnd: eligibleCutoff,
      evaluatedAt: currentIso,
    };
  }

  let goodCount = 0;
  /** @type {number[]} */
  const badIds = [];
  for (const row of rows) {
    const createdMs = new Date(row.created_at).getTime();
    const judgedMs = row.judged_at ? new Date(row.judged_at).getTime() : Number.NaN;
    if (
      row.status === 'judged' &&
      Number.isFinite(judgedMs) &&
      judgedMs - createdMs <= targetSeconds * 1_000
    ) {
      goodCount += 1;
    } else {
      badIds.push(Number(row.id));
    }
  }

  const badCount = eligibleCount - goodCount;
  const sliRatio = Number((goodCount / eligibleCount).toFixed(4));
  const breached = sliRatio < threshold;

  return {
    sloName: SLO_NAME,
    status: /** @type {'ok' | 'breached'} */ (breached ? 'breached' : 'ok'),
    sliRatio,
    thresholdRatio: threshold,
    eligibleCount,
    goodCount,
    badCount,
    badIds,
    windowStart,
    windowEnd: eligibleCutoff,
    evaluatedAt: currentIso,
  };
}

/**
 * Worker-side SLO evaluation with atomic alert deduplication (`slo_alerts_one_open_idx`).
 *
 * @param {import('../repo/db.js').Queryable} db
 * @param {{
 *   now?: () => Date,
 *   windowMinutes?: number,
 *   targetSeconds?: number,
 *   threshold?: number,
 *   logger?: ReturnType<typeof import('./logger.js').createLogger> | null,
 *   webhookUrl?: string | null,
 *   note?: string | null,
 * }} [options]
 */
export async function evaluateJudgeSlo(
  db,
  {
    now = () => new Date(),
    windowMinutes = 15,
    targetSeconds = 60,
    threshold = 0.95,
    logger = null,
    webhookUrl = process.env.ALERT_WEBHOOK_URL || null,
    note = null,
  } = {},
) {
  const computed = await computeJudgeSlo(db, { now, windowMinutes, targetSeconds, threshold });
  if (computed.status === 'insufficient_data') {
    return computed;
  }

  const {
    evaluatedAt: currentIso,
    windowStart,
    windowEnd: eligibleCutoff,
    sliRatio,
    eligibleCount,
    goodCount,
    badCount,
    badIds,
  } = computed;
  const breached = computed.status === 'breached';

  if (breached) {
    const sampleIds = badIds.slice(0, 10);
    const { rows: inserted } = await db.query(
      `INSERT INTO slo_alerts
         (slo_name, state, fired_at, window_start, window_end, sli_ratio, threshold_ratio,
          eligible_count, good_count, bad_count, sample_submission_ids, notified_via, note)
       VALUES ($1, 'firing', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (slo_name) WHERE state = 'firing' DO NOTHING
       RETURNING id`,
      [
        SLO_NAME,
        currentIso,
        windowStart,
        eligibleCutoff,
        sliRatio,
        threshold,
        eligibleCount,
        goodCount,
        badCount,
        JSON.stringify(sampleIds),
        webhookUrl ? 'ops_log+dashboard+webhook' : 'ops_log+dashboard',
        note,
      ],
    );
    if (inserted.length > 0) {
      logger?.error('slo.alert.fired', {
        sloName: SLO_NAME,
        sliRatio,
        thresholdRatio: threshold,
        eligibleCount,
        goodCount,
        badCount,
        firedAt: currentIso,
        sampleSubmissionIds: sampleIds,
      });
      if (webhookUrl) {
        try {
          await fetch(webhookUrl, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              sloName: SLO_NAME,
              state: 'firing',
              firedAt: currentIso,
              sliRatio,
              threshold,
              eligibleCount,
              goodCount,
              badCount,
            }),
          });
        } catch {
          // Best-effort webhook notification.
        }
      }
    }
  } else {
    const { rows: resolvedRows } = await db.query(
      `UPDATE slo_alerts SET state = 'resolved', resolved_at = $2
        WHERE slo_name = $1 AND state = 'firing'
        RETURNING id`,
      [SLO_NAME, currentIso],
    );
    if (resolvedRows.length > 0) {
      logger?.info('slo.alert.resolved', {
        sloName: SLO_NAME,
        sliRatio,
        thresholdRatio: threshold,
        resolvedAt: currentIso,
      });
    }
  }

  return computed;
}

/**
 * @param {import('../repo/db.js').Queryable} db
 * @param {number} [limit]
 */
export async function listSloAlerts(db, limit = 50) {
  const { rows } = await db.query(
    `SELECT id, slo_name, state, fired_at, resolved_at, window_start, window_end,
            sli_ratio, threshold_ratio, eligible_count, good_count, bad_count,
            sample_submission_ids, notified_via, note
       FROM slo_alerts
      ORDER BY fired_at DESC, id DESC
      LIMIT $1`,
    [limit],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    sloName: String(row.slo_name),
    state: String(row.state),
    firedAt: new Date(row.fired_at).toISOString(),
    resolvedAt: row.resolved_at ? new Date(row.resolved_at).toISOString() : null,
    windowStart: new Date(row.window_start).toISOString(),
    windowEnd: new Date(row.window_end).toISOString(),
    sliRatio: Number(row.sli_ratio),
    thresholdRatio: Number(row.threshold_ratio),
    eligibleCount: Number(row.eligible_count),
    goodCount: Number(row.good_count),
    badCount: Number(row.bad_count),
    sampleSubmissionIds: row.sample_submission_ids ?? [],
    notifiedVia: String(row.notified_via),
    note: row.note ?? null,
  }));
}

/**
 * Create an activity-aware SLO monitor for the worker process.
 * Zero DB queries while idle (`lastActivityAtMs === 0` or >16m since last activity),
 * and `markActivity()` is called at job claim time so even a stuck first job
 * triggers SLO evaluation.
 *
 * @param {{
 *   db: import('../repo/db.js').Queryable,
 *   logger?: ReturnType<typeof import('./logger.js').createLogger> | null,
 *   activeWindowMs?: number,
 *   now?: () => Date,
 * }} options
 */
export function createSloMonitor({
  db,
  logger = null,
  activeWindowMs = 16 * 60_000,
  now = () => new Date(),
}) {
  let lastActivityAtMs = 0;

  function markActivity() {
    lastActivityAtMs = now().getTime();
  }

  async function tick() {
    if (lastActivityAtMs === 0) return null;
    if (now().getTime() - lastActivityAtMs > activeWindowMs) return null;
    return evaluateJudgeSlo(db, { now, logger });
  }

  return { markActivity, tick };
}
