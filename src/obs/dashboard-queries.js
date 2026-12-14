/**
 * Dashboard & C4 lab summary queries (PA5_PLAN.md G3 & §5).
 * Computes all 5 required metric groups directly from Postgres (Neon/PGlite).
 */

/**
 * @param {number[]} sortedAsc
 * @param {number} q in [0, 1]
 * @returns {number}
 */
export function percentile(sortedAsc, q) {
  if (sortedAsc.length === 0) return 0;
  const idx = Math.min(sortedAsc.length - 1, Math.max(0, Math.ceil(q * sortedAsc.length) - 1));
  return sortedAsc[idx] ?? 0;
}

/**
 * @param {number[]} values
 * @returns {{ count: number, p50: number, p95: number, max: number }}
 */
export function summarizeLatencies(values) {
  if (values.length === 0) return { count: 0, p50: 0, p95: 0, max: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  return {
    count: sorted.length,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    max: sorted[sorted.length - 1] ?? 0,
  };
}

/**
 * @param {import('../repo/db.js').Db | import('../repo/db.js').Queryable} db
 * @param {import('./http-metrics.js').HttpMetricBucket[]} buckets
 * @returns {Promise<void>}
 */
export async function upsertHttpMetricBuckets(db, buckets) {
  if (buckets.length === 0) return;
  /** @param {import('../repo/db.js').Queryable} tx */
  const runBatch = async (tx) => {
    for (const bucket of buckets) {
      await tx.query(
        `INSERT INTO http_metrics_1m
           (bucket_ts, route_group, method, req_count, err_4xx_count, err_5xx_count, latency_sum_ms, latency_max_ms)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (bucket_ts, route_group, method) DO UPDATE SET
           req_count      = http_metrics_1m.req_count + EXCLUDED.req_count,
           err_4xx_count  = http_metrics_1m.err_4xx_count + EXCLUDED.err_4xx_count,
           err_5xx_count  = http_metrics_1m.err_5xx_count + EXCLUDED.err_5xx_count,
           latency_sum_ms = http_metrics_1m.latency_sum_ms + EXCLUDED.latency_sum_ms,
           latency_max_ms = GREATEST(http_metrics_1m.latency_max_ms, EXCLUDED.latency_max_ms)`,
        [
          bucket.bucketTs,
          bucket.routeGroup,
          bucket.method,
          bucket.reqCount,
          bucket.err4xxCount,
          bucket.err5xxCount,
          bucket.latencySumMs,
          bucket.latencyMaxMs,
        ],
      );
    }
  };
  if ('transaction' in db && typeof db.transaction === 'function') {
    await db.transaction(runBatch);
  } else {
    await runBatch(db);
  }
}

/**
 * @param {import('../repo/db.js').Queryable} db
 * @param {{ from: string, to: string, labId?: number | null, now?: () => Date }} filter
 */
export async function queryPostgresDashboard(
  db,
  { from, to, labId = null, now = () => new Date() },
) {
  const nowMs = now().getTime();
  const windowMinutes = Math.max(1, (Date.parse(to) - Date.parse(from)) / 60_000);

  // 1. HTTP Traffic & Errors
  const { rows: httpRows } = await db.query(
    `SELECT bucket_ts, SUM(req_count)::int AS reqs, SUM(err_4xx_count)::int AS err4xx,
            SUM(err_5xx_count)::int AS err5xx, SUM(latency_sum_ms)::bigint AS lat_sum,
            MAX(latency_max_ms)::int AS lat_max
       FROM http_metrics_1m
      WHERE bucket_ts >= date_trunc('minute', $1::timestamptz)
        AND bucket_ts <= $2::timestamptz
      GROUP BY bucket_ts
      ORDER BY bucket_ts ASC`,
    [from, to],
  );
  let totalRequests = 0;
  let err4xx = 0;
  let err5xx = 0;
  let latSum = 0;
  let maxLatencyMs = 0;
  const series = httpRows.map((row) => {
    const reqs = Number(row.reqs ?? 0);
    const e4 = Number(row.err4xx ?? 0);
    const e5 = Number(row.err5xx ?? 0);
    totalRequests += reqs;
    err4xx += e4;
    err5xx += e5;
    latSum += Number(row.lat_sum ?? 0);
    maxLatencyMs = Math.max(maxLatencyMs, Number(row.lat_max ?? 0));
    return {
      bucketTs: new Date(row.bucket_ts).toISOString(),
      requests: reqs,
      err4xx: e4,
      err5xx: e5,
    };
  });

  // 2. Queue Health (filter by labId when provided)
  /** @type {any[]} */
  const qParams = [];
  const qLabJoin =
    labId !== null ? 'JOIN submissions s ON s.id = j.submission_id WHERE s.lab_id = $1' : '';
  if (labId !== null) qParams.push(labId);
  const { rows: queueRows } = await db.query(
    `SELECT j.status, coalesce(j.queued_at, j.created_at) AS queued_at
       FROM jobs j ${qLabJoin}`,
    qParams,
  );
  let queuedCount = 0;
  let claimedCount = 0;
  let failedCount = 0;
  let oldestQueuedMs = 0;
  for (const row of queueRows) {
    if (row.status === 'queued') {
      queuedCount += 1;
      const age = Math.max(0, nowMs - new Date(row.queued_at).getTime());
      if (age > oldestQueuedMs) oldestQueuedMs = age;
    } else if (row.status === 'claimed') {
      claimedCount += 1;
    } else if (row.status === 'failed') {
      failedCount += 1;
    }
  }

  // 3. Judge & E2E Latencies
  /** @type {any[]} */
  const latParams = [from, to];
  const latLabCond = labId !== null ? 'AND s.lab_id = $3' : '';
  if (labId !== null) latParams.push(labId);
  const { rows: latRows } = await db.query(
    `SELECT EXTRACT(EPOCH FROM (s.judged_at - s.created_at)) * 1000 AS e2e_ms,
            EXTRACT(EPOCH FROM (j.finished_at - j.claimed_at)) * 1000 AS judge_ms
       FROM submissions s
       LEFT JOIN jobs j ON j.submission_id = s.id
      WHERE s.status = 'judged'
        AND s.created_at >= $1::timestamptz
        AND s.created_at <= $2::timestamptz
        ${latLabCond}`,
    latParams,
  );
  /** @type {number[]} */
  const e2eValues = [];
  /** @type {number[]} */
  const judgeValues = [];
  for (const row of latRows) {
    if (row.e2e_ms !== null && row.e2e_ms !== undefined) {
      e2eValues.push(Math.max(0, Math.round(Number(row.e2e_ms))));
    }
    if (row.judge_ms !== null && row.judge_ms !== undefined) {
      judgeValues.push(Math.max(0, Math.round(Number(row.judge_ms))));
    }
  }

  // 4. Model Calls (answered, error, timeout)
  const { rows: modelRows } = await db.query(
    `SELECT c.submission_id, c.provider, c.model, c.tokens_in, c.tokens_out,
            c.latency_ms, c.cost_usd, c.outcome
       FROM model_calls c
       JOIN submissions s ON s.id = c.submission_id
      WHERE c.created_at >= $1::timestamptz
        AND c.created_at <= $2::timestamptz
        ${latLabCond}`,
    latParams,
  );
  let answeredCalls = 0;
  let errorCalls = 0;
  let timeoutCalls = 0;
  /** @type {number[]} */
  const modelLatencies = [];
  /** @type {Set<number>} */
  const distinctSubmissions = new Set();
  /** @type {Map<string, { provider: string, model: string, calls: number, answered: number, error: number, timeout: number, tokensIn: number, tokensOut: number, costUsd: number }>} */
  const byModelMap = new Map();

  for (const row of modelRows) {
    distinctSubmissions.add(Number(row.submission_id));
    const provider = String(row.provider ?? 'google');
    const model = String(row.model ?? 'unknown');
    const outcome = String(row.outcome ?? 'answered');
    const latency = Math.max(0, Number(row.latency_ms ?? 0));
    const tokensIn = Number(row.tokens_in ?? 0);
    const tokensOut = Number(row.tokens_out ?? 0);
    const costUsd = Number(row.cost_usd ?? 0);

    modelLatencies.push(latency);
    if (outcome === 'timeout') timeoutCalls += 1;
    else if (outcome === 'error') errorCalls += 1;
    else answeredCalls += 1;

    const key = `${provider}|${model}`;
    const agg = byModelMap.get(key) ?? {
      provider,
      model,
      calls: 0,
      answered: 0,
      error: 0,
      timeout: 0,
      tokensIn: 0,
      tokensOut: 0,
      costUsd: 0,
    };
    agg.calls += 1;
    if (outcome === 'timeout') agg.timeout += 1;
    else if (outcome === 'error') agg.error += 1;
    else agg.answered += 1;
    agg.tokensIn += tokensIn;
    agg.tokensOut += tokensOut;
    agg.costUsd += costUsd;
    byModelMap.set(key, agg);
  }
  const modelLatencyStats = summarizeLatencies(modelLatencies);

  // 5. Unsure rate & per-lab spend vs cap
  const { rows: verdictRows } = await db.query(
    `SELECT v.verdict, v.unsure_reason
       FROM verdicts v
       JOIN submissions s ON s.id = v.submission_id
      WHERE s.created_at >= $1::timestamptz
        AND s.created_at <= $2::timestamptz
        ${latLabCond}`,
    latParams,
  );
  let totalVerdicts = 0;
  let unsureVerdicts = 0;
  /** @type {Map<string, number>} */
  const reasonMap = new Map();
  for (const row of verdictRows) {
    totalVerdicts += 1;
    if (row.verdict === 'unsure') {
      unsureVerdicts += 1;
      const reason = String(row.unsure_reason ?? 'unknown');
      reasonMap.set(reason, (reasonMap.get(reason) ?? 0) + 1);
    }
  }

  /** @type {any[]} */
  const labParams = [from, to];
  const labWhere = labId !== null ? 'WHERE l.id = $3' : '';
  if (labId !== null) labParams.push(labId);
  const { rows: labRows } = await db.query(
    `SELECT l.id, l.title, l.cost_cap_usd,
            (SELECT COUNT(*)::int FROM submissions s
              WHERE s.lab_id = l.id AND s.created_at >= $1::timestamptz AND s.created_at <= $2::timestamptz) AS sub_count,
            (SELECT COUNT(DISTINCT c.submission_id)::int FROM model_calls c
               JOIN submissions s ON s.id = c.submission_id
              WHERE s.lab_id = l.id AND c.created_at >= $1::timestamptz AND c.created_at <= $2::timestamptz) AS model_subs,
            (SELECT COUNT(*)::int FROM model_calls c
               JOIN submissions s ON s.id = c.submission_id
              WHERE s.lab_id = l.id AND c.created_at >= $1::timestamptz AND c.created_at <= $2::timestamptz) AS model_calls,
            (SELECT COALESCE(SUM(c.cost_usd), 0)::float8 FROM model_calls c
               JOIN submissions s ON s.id = c.submission_id
              WHERE s.lab_id = l.id AND c.created_at >= $1::timestamptz AND c.created_at <= $2::timestamptz) AS window_spent_usd,
            (SELECT COALESCE(SUM(c.cost_usd), 0)::float8 FROM model_calls c
               JOIN submissions s ON s.id = c.submission_id
              WHERE s.lab_id = l.id) AS cumulative_spent_usd
       FROM labs l
       ${labWhere}
       ORDER BY l.id DESC`,
    labParams,
  );
  const labs = labRows.map((row) => {
    const windowSpentUsd = Number(row.window_spent_usd ?? 0);
    const spentUsd = Number(row.cumulative_spent_usd ?? 0);
    const costCapUsd = Number(row.cost_cap_usd ?? 1);
    return {
      labId: Number(row.id),
      title: String(row.title),
      submissionsCount: Number(row.sub_count ?? 0),
      distinctModelSubmissions: Number(row.model_subs ?? 0),
      modelCalls: Number(row.model_calls ?? 0),
      windowSpentUsd,
      spentUsd,
      costCapUsd,
      capUsagePct: costCapUsd > 0 ? (spentUsd / costCapUsd) * 100 : 0,
    };
  });

  return {
    filter: { from, to, labId },
    http: {
      totalRequests,
      rpm: Number((totalRequests / windowMinutes).toFixed(2)),
      err4xx,
      err5xx,
      errorRate4xx: totalRequests > 0 ? err4xx / totalRequests : 0,
      errorRate5xx: totalRequests > 0 ? err5xx / totalRequests : 0,
      avgLatencyMs: totalRequests > 0 ? Math.round(latSum / totalRequests) : 0,
      maxLatencyMs,
      series,
    },
    queue: {
      queuedCount,
      claimedCount,
      failedCount,
      oldestQueuedAgeSec: Math.round(oldestQueuedMs / 1000),
    },
    latency: {
      judgeMs: summarizeLatencies(judgeValues),
      e2eMs: summarizeLatencies(e2eValues),
    },
    model: {
      totalCalls: modelRows.length,
      answeredCalls,
      errorCalls,
      timeoutCalls,
      latencyP50Ms: modelLatencyStats.p50,
      latencyP95Ms: modelLatencyStats.p95,
      byModel: [...byModelMap.values()],
    },
    quality: {
      totalVerdicts,
      unsureVerdicts,
      unsureRate: totalVerdicts > 0 ? unsureVerdicts / totalVerdicts : 0,
      unsureByReason: [...reasonMap.entries()].map(([reason, count]) => ({ reason, count })),
      distinctModelSubmissions: distinctSubmissions.size,
      labs,
    },
  };
}

/**
 * C4 reconciliation summary for one lab (no direct DB access needed by load script).
 *
 * @param {import('../repo/db.js').Queryable} db
 * @param {{ labId: number, from?: string | null, to?: string | null }} filter
 */
export async function queryPostgresLabSummary(db, { labId, from = null, to = null }) {
  const { rows: labRows } = await db.query(
    'SELECT id, title, cost_cap_usd FROM labs WHERE id = $1',
    [labId],
  );
  const lab = labRows[0];
  if (!lab) return null;

  /** @type {any[]} */
  const params = [labId];
  let timeCond = '';
  if (from !== null) {
    params.push(from);
    timeCond += ` AND s.created_at >= $${params.length}::timestamptz`;
  }
  if (to !== null) {
    params.push(to);
    timeCond += ` AND s.created_at <= $${params.length}::timestamptz`;
  }

  const { rows: subRows } = await db.query(
    `SELECT s.id, s.status, s.created_at, s.judged_at,
            j.finished_at AS job_finished_at,
            j.updated_at AS job_updated_at,
            EXTRACT(EPOCH FROM (s.judged_at - s.created_at)) * 1000 AS e2e_ms
       FROM submissions s
       LEFT JOIN jobs j ON j.submission_id = s.id
      WHERE s.lab_id = $1 ${timeCond}
      ORDER BY s.id ASC`,
    params,
  );

  let judgedCount = 0;
  let errorCount = 0;
  let queuedCount = 0;
  let judgingCount = 0;
  /** @type {string | null} */
  let firstReceivedAt = null;
  /** @type {string | null} */
  let lastJudgedAt = null;
  /** @type {string | null} */
  let lastTerminalAt = null;
  /** @type {number[]} */
  const e2eValues = [];

  for (const row of subRows) {
    const createdIso = new Date(row.created_at).toISOString();
    if (firstReceivedAt === null || createdIso < firstReceivedAt) firstReceivedAt = createdIso;
    if (row.status === 'judged') {
      judgedCount += 1;
      if (row.judged_at) {
        const judgedIso = new Date(row.judged_at).toISOString();
        if (lastJudgedAt === null || judgedIso > lastJudgedAt) lastJudgedAt = judgedIso;
      }
      const termRaw = row.job_finished_at ?? row.judged_at;
      if (termRaw) {
        const termIso = new Date(termRaw).toISOString();
        if (lastTerminalAt === null || termIso > lastTerminalAt) lastTerminalAt = termIso;
      }
      if (row.e2e_ms !== null && row.e2e_ms !== undefined) {
        e2eValues.push(Math.max(0, Math.round(Number(row.e2e_ms))));
      }
    } else if (row.status === 'error') {
      errorCount += 1;
      const termRaw = row.job_finished_at ?? row.job_updated_at ?? row.created_at;
      const termIso = new Date(termRaw).toISOString();
      if (lastTerminalAt === null || termIso > lastTerminalAt) lastTerminalAt = termIso;
    } else if (row.status === 'queued') {
      queuedCount += 1;
    } else if (row.status === 'judging') {
      judgingCount += 1;
    }
  }

  const { rows: mcRows } = await db.query(
    `SELECT c.submission_id, c.outcome, c.cost_usd
       FROM model_calls c
       JOIN submissions s ON s.id = c.submission_id
      WHERE s.lab_id = $1 ${timeCond}`,
    params,
  );
  /** @type {Set<number>} */
  const distinctModelSubs = new Set();
  let modelCallsAnswered = 0;
  let modelCallsFailed = 0;
  let modelCallsTimeout = 0;
  let costUsd = 0;
  for (const row of mcRows) {
    distinctModelSubs.add(Number(row.submission_id));
    costUsd += Number(row.cost_usd ?? 0);
    if (row.outcome === 'timeout') modelCallsTimeout += 1;
    else if (row.outcome === 'error') modelCallsFailed += 1;
    else modelCallsAnswered += 1;
  }

  const { rows: unsureRows } = await db.query(
    `SELECT COUNT(*)::int AS cnt
       FROM verdicts v
       JOIN submissions s ON s.id = v.submission_id
      WHERE s.lab_id = $1 AND v.verdict = 'unsure' ${timeCond}`,
    params,
  );

  const queueDrainedAt =
    subRows.length > 0 && queuedCount === 0 && judgingCount === 0 ? lastTerminalAt : null;
  const e2eSummary = summarizeLatencies(e2eValues);

  return {
    labId: Number(lab.id),
    title: String(lab.title),
    receivedCount: subRows.length,
    judgedCount,
    errorCount,
    queuedCount,
    judgingCount,
    distinctModelSubmissions: distinctModelSubs.size,
    modelCallsTotal: mcRows.length,
    modelCallsAnswered,
    modelCallsFailed,
    modelCallsTimeout,
    unsureCount: Number(unsureRows[0]?.cnt ?? 0),
    costUsd,
    costCapUsd: Number(lab.cost_cap_usd ?? 1),
    firstReceivedAt,
    lastJudgedAt,
    queueDrainedAt,
    e2eLatencyMs: { p50: e2eSummary.p50, p95: e2eSummary.p95 },
  };
}
