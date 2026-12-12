/**
 * SLO evaluator & alerting (PA5_PLAN.md G4).
 * Window: 15 minutes; Target: >= 95% of submissions observed for >= 60s
 * reach `judged` within 60s. Insufficient data does not fire false alerts.
 */

export const SLO_NAME = 'judge_e2e_60s_95pct_15m';

/**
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
      status: /** @type {const} */ ('insufficient_data'),
      sliRatio: null,
      thresholdRatio: threshold,
      eligibleCount: 0,
      goodCount: 0,
      badCount: 0,
      windowStart,
      windowEnd: eligibleCutoff,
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

  const { rows: openRows } = await db.query(
    `SELECT id FROM slo_alerts WHERE slo_name = $1 AND state = 'firing' ORDER BY id DESC LIMIT 1`,
    [SLO_NAME],
  );
  const openAlertId = openRows[0] ? Number(openRows[0].id) : null;

  if (breached && openAlertId === null) {
    const sampleIds = badIds.slice(0, 10);
    await db.query(
      `INSERT INTO slo_alerts
         (slo_name, state, fired_at, window_start, window_end, sli_ratio, threshold_ratio,
          eligible_count, good_count, bad_count, sample_submission_ids, notified_via, note)
       VALUES ($1, 'firing', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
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
  } else if (!breached && openAlertId !== null) {
    await db.query(`UPDATE slo_alerts SET state = 'resolved', resolved_at = $2 WHERE id = $1`, [
      openAlertId,
      currentIso,
    ]);
    logger?.info('slo.alert.resolved', {
      sloName: SLO_NAME,
      sliRatio,
      thresholdRatio: threshold,
      resolvedAt: currentIso,
    });
  }

  return {
    sloName: SLO_NAME,
    status: /** @type {'ok' | 'breached'} */ (breached ? 'breached' : 'ok'),
    sliRatio,
    thresholdRatio: threshold,
    eligibleCount,
    goodCount,
    badCount,
    windowStart,
    windowEnd: eligibleCutoff,
  };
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
