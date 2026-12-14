import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { createApp } from '../../src/app.js';
import { upsertHttpMetricBuckets } from '../../src/obs/dashboard-queries.js';
import { createHttpMetricsCollector, normalizeRouteGroup } from '../../src/obs/http-metrics.js';
import { createPostgresWebStore } from '../../src/web/postgres-store.js';
import { createTestDb } from '../queue/helpers.js';

/**
 * @param {ReturnType<typeof createApp>} app
 * @returns {Promise<{ base: string, close: () => Promise<void> }>}
 */
function start(app) {
  const srv = createServer(app.handler);
  return new Promise((resolve) => {
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (addr === null || typeof addr === 'string') throw new Error('bad address');
      resolve({
        base: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((done) => srv.close(() => done())),
      });
    });
  });
}

/**
 * @param {string} base
 * @param {string} token
 * @returns {Promise<string>}
 */
async function login(base, token) {
  const res = await fetch(`${base}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }),
    redirect: 'manual',
  });
  assert.equal(res.status, 303);
  const cookie = res.headers.get('set-cookie');
  assert.ok(cookie);
  return cookie.split(';')[0] ?? '';
}

test('normalizeRouteGroup collapses numeric IDs to prevent high-cardinality metrics', () => {
  assert.equal(normalizeRouteGroup('/student/labs/42/submit'), '/student/labs/:id/submit');
  assert.equal(normalizeRouteGroup('/v1/labs/7/submissions'), '/v1/labs/:id/submissions');
  assert.equal(normalizeRouteGroup('/ops/traces/19'), '/ops/traces/:id');
  assert.equal(normalizeRouteGroup('/ops/api/labs/5/summary'), '/ops/api/labs/:id/summary');
});

test('http metrics collector skips DB flush when idle and batches active requests', async () => {
  /** @type {any[]} */
  const flushed = [];
  let nowMs = Date.parse('2026-12-12T10:00:15.000Z');
  const collector = createHttpMetricsCollector({
    store: {
      async recordHttpMetrics(buckets) {
        flushed.push(...buckets);
      },
    },
    flushIntervalMs: 0,
    now: () => new Date(nowMs),
  });

  // Idle flush must do zero store writes.
  await collector.flush();
  assert.equal(flushed.length, 0);

  collector.record({
    method: 'POST',
    pathname: '/student/labs/1/submit',
    statusCode: 303,
    durationMs: 24,
  });
  collector.record({
    method: 'POST',
    pathname: '/student/labs/2/submit',
    statusCode: 500,
    durationMs: 80,
  });
  await collector.flush();

  assert.equal(flushed.length, 1);
  assert.equal(flushed[0].bucketTs, '2026-12-12T10:00:00.000Z');
  assert.equal(flushed[0].routeGroup, '/student/labs/:id/submit');
  assert.equal(flushed[0].reqCount, 2);
  assert.equal(flushed[0].err4xxCount, 0);
  assert.equal(flushed[0].err5xxCount, 1);
  assert.equal(flushed[0].latencySumMs, 104);
  assert.equal(flushed[0].latencyMaxMs, 80);
});

test('http metrics collector restores unsent buckets when DB flush fails', async () => {
  let shouldFail = true;
  /** @type {any[]} */
  const flushed = [];
  const collector = createHttpMetricsCollector({
    store: {
      async recordHttpMetrics(buckets) {
        if (shouldFail) throw new Error('transient db outage');
        flushed.push(...buckets);
      },
    },
    flushIntervalMs: 0,
    now: () => new Date('2026-12-12T10:01:00.000Z'),
  });

  collector.record({ method: 'GET', pathname: '/ops/dashboard', statusCode: 200, durationMs: 12 });
  await collector.flush();
  assert.equal(flushed.length, 0);

  shouldFail = false;
  await collector.flush();
  assert.equal(flushed.length, 1);
  assert.equal(flushed[0].reqCount, 1);
  assert.equal(flushed[0].routeGroup, '/ops/dashboard');
});

test('dashboard and lab summary filter by labId and time window accurately across all 5 metric groups', async (t) => {
  const db = await createTestDb();
  t.after(() => db.close());
  const webStore = await createPostgresWebStore({ db });
  const metrics = createHttpMetricsCollector({ store: webStore, flushIntervalMs: 0 });

  const app = createApp({ webStore, metrics });
  const srv = await start(app);
  t.after(() => srv.close());

  const ta = webStore.findUserByToken('ta1-token');
  const sv1 = webStore.findUserByToken('sv1-token');
  const sv2 = webStore.findUserByToken('sv2-token');
  assert.ok(ta && sv1 && sv2);

  const lab1 = await webStore.createLab({
    classId: ta.classId,
    title: 'Lab One',
    statement: 'S1',
    tests: [],
    constraints: [{ text: 'C1', deduction: 5 }],
    createdBy: ta.id,
    now: new Date(),
  });
  const lab2 = await webStore.createLab({
    classId: ta.classId,
    title: 'Lab Two',
    statement: 'S2',
    tests: [],
    constraints: [{ text: 'C2', deduction: 5 }],
    createdBy: ta.id,
    now: new Date(),
  });

  const sub1 = await webStore.createSubmission({
    labId: lab1.id,
    studentId: sv1.id,
    sourceCode: 'int main(){}',
    submittedAt: new Date().toISOString(),
  });
  const sub2 = await webStore.createSubmission({
    labId: lab1.id,
    studentId: sv2.id,
    sourceCode: 'int main(){}',
    submittedAt: new Date().toISOString(),
  });
  const sub3 = await webStore.createSubmission({
    labId: lab2.id,
    studentId: sv1.id,
    sourceCode: 'int main(){}',
    submittedAt: new Date().toISOString(),
  });

  // Mark sub1 judged (20s E2E, 10s judge), sub2 queued (45s old), sub3 judged in lab2
  const baseMs = Date.now() - 60_000;
  await db.query(
    `UPDATE submissions SET status = 'judged', created_at = $2, judging_started_at = $3, judged_at = $4 WHERE id = $1`,
    [
      sub1.id,
      new Date(baseMs).toISOString(),
      new Date(baseMs + 10_000).toISOString(),
      new Date(baseMs + 20_000).toISOString(),
    ],
  );
  await db.query(
    `UPDATE jobs SET status = 'done', created_at = $2, claimed_at = $3, finished_at = $4 WHERE submission_id = $1`,
    [
      sub1.id,
      new Date(baseMs).toISOString(),
      new Date(baseMs + 10_000).toISOString(),
      new Date(baseMs + 20_000).toISOString(),
    ],
  );
  await db.query(`UPDATE jobs SET created_at = $2, queued_at = $2 WHERE submission_id = $1`, [
    sub2.id,
    new Date(Date.now() - 45_000).toISOString(),
  ]);
  await db.query(
    `UPDATE submissions SET status = 'judged', created_at = $2, judged_at = $3 WHERE id = $1`,
    [sub3.id, new Date(baseMs).toISOString(), new Date(baseMs + 5_000).toISOString()],
  );
  await db.query(`UPDATE jobs SET status = 'done' WHERE submission_id = $1`, [sub3.id]);

  // Verdicts: 1 pass + 1 unsure(timeout) in lab1; 1 pass in lab2
  await webStore.addVerdict({
    submissionId: sub1.id,
    constraintId: lab1.constraints[0].id,
    verdict: 'unsure',
    decidedBy: 'fallback',
    unsureReason: 'timeout',
  });
  await webStore.addVerdict({
    submissionId: sub3.id,
    constraintId: lab2.constraints[0].id,
    verdict: 'pass',
    decidedBy: 'model',
  });

  // Model calls: 1 answered + 1 timeout in lab1; 1 answered in lab2
  await db.query(
    `INSERT INTO model_calls (submission_id, constraint_id, provider, model, tokens_in, tokens_out, latency_ms, cost_usd, outcome)
     VALUES ($1, $2, 'google', 'gemini-3.1-flash-lite', 100, 20, 400, 0.0005, 'answered'),
            ($1, $2, 'google', 'gemini-3.1-flash-lite', 0, 0, 20000, 0, 'timeout'),
            ($3, $4, 'fit-ai', 'Qwen-27B', 200, 30, 600, 0.0012, 'answered')`,
    [sub1.id, lab1.constraints[0].id, sub3.id, lab2.constraints[0].id],
  );

  // Hit an HTTP endpoint and flush metrics
  const observerCookie = await login(srv.base, 'observer-token');
  await metrics.flush();

  const dashRes = await fetch(`${srv.base}/ops/api/dashboard?labId=${lab1.id}`, {
    headers: { cookie: observerCookie },
  });
  assert.equal(dashRes.status, 200);
  /** @type {any} */
  const dash = await dashRes.json();

  assert.ok(dash.http.totalRequests >= 1);
  assert.equal(dash.queue.queuedCount, 1);
  assert.ok(dash.queue.oldestQueuedAgeSec >= 40);
  assert.equal(dash.latency.judgeMs.count, 1);
  assert.equal(dash.model.totalCalls, 2);
  assert.equal(dash.model.answeredCalls, 1);
  assert.equal(dash.model.timeoutCalls, 1);
  assert.equal(dash.quality.distinctModelSubmissions, 1);
  assert.equal(dash.quality.unsureVerdicts, 1);
  assert.equal(dash.quality.labs.length, 1);
  assert.ok(Math.abs(dash.quality.labs[0].spentUsd - 0.0005) < 1e-6);

  // Check Lab 1 summary endpoint for C4
  const summaryRes = await fetch(`${srv.base}/ops/api/labs/${lab1.id}/summary`, {
    headers: { cookie: observerCookie },
  });
  assert.equal(summaryRes.status, 200);
  /** @type {any} */
  const summary = await summaryRes.json();
  assert.equal(summary.labId, lab1.id);
  assert.equal(summary.receivedCount, 2);
  assert.equal(summary.judgedCount, 1);
  assert.equal(summary.queuedCount, 1);
  assert.equal(summary.distinctModelSubmissions, 1);
  assert.equal(summary.modelCallsTotal, 2);
  assert.equal(summary.modelCallsTimeout, 1);
  assert.equal(summary.queueDrainedAt, null);

  // Check HTML dashboard renders for observer and blocks student
  const htmlRes = await fetch(`${srv.base}/ops/dashboard?labId=${lab1.id}`, {
    headers: { cookie: observerCookie },
  });
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.match(html, /Dashboard vận hành/);
  assert.match(html, /Lab One/);

  const svCookie = await login(srv.base, 'sv1-token');
  assert.equal(
    (await fetch(`${srv.base}/ops/dashboard`, { headers: { cookie: svCookie } })).status,
    403,
  );
  assert.equal(
    (
      await fetch(`${srv.base}/ops/api/labs/${lab1.id}/summary`, {
        headers: { cookie: svCookie },
      })
    ).status,
    403,
  );
});

test('dashboard computes cumulative capUsagePct >100% across windows, tracks failed queueDrainedAt, and rolls back partial metrics batches', async (t) => {
  const db = await createTestDb();
  t.after(() => db.close());
  const webStore = await createPostgresWebStore({ db });
  const ta = webStore.findUserByToken('ta1-token');
  const sv1 = webStore.findUserByToken('sv1-token');
  assert.ok(ta && sv1);

  const lab = await webStore.createLab({
    classId: ta.classId,
    title: 'Cap & Drain Lab',
    statement: 'S',
    tests: [],
    constraints: [{ text: 'C1', deduction: 5 }],
    createdBy: ta.id,
    now: new Date(),
  });
  const sub = await webStore.createSubmission({
    labId: lab.id,
    studentId: sv1.id,
    sourceCode: 'int main(){}',
    submittedAt: new Date().toISOString(),
  });

  // Old spend (2h ago) exceeding $1 cap -> $1.25 -> capUsagePct must be 125% even on a 15m window
  const oldCallAt = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
  await db.query(
    `INSERT INTO model_calls (submission_id, constraint_id, provider, model, tokens_in, tokens_out, latency_ms, cost_usd, outcome, created_at)
     VALUES ($1, $2, 'google', 'gemini-3.1-flash-lite', 100, 20, 200, 1.25, 'answered', $3)`,
    [sub.id, lab.constraints[0].id, oldCallAt],
  );

  // Mark job & submission failed with finished_at
  const termAt = new Date(Date.now() - 10_000).toISOString();
  await db.query(`UPDATE submissions SET status = 'error' WHERE id = $1`, [sub.id]);
  await db.query(
    `UPDATE jobs SET status = 'failed', finished_at = $2, updated_at = $2 WHERE submission_id = $1`,
    [sub.id, termAt],
  );

  const dash = await webStore.queryDashboard({
    from: new Date(Date.now() - 15 * 60_000).toISOString(),
    to: new Date().toISOString(),
    labId: lab.id,
  });
  assert.equal(dash.quality.labs[0].windowSpentUsd, 0);
  assert.ok(Math.abs(dash.quality.labs[0].spentUsd - 1.25) < 1e-6);
  assert.ok(dash.quality.labs[0].capUsagePct > 120);

  const summary = await webStore.queryLabSummary({ labId: lab.id });
  assert.ok(summary);
  assert.equal(summary.errorCount, 1);
  assert.equal(summary.queueDrainedAt, termAt);

  // Atomic HTTP metrics batch: failure on 2nd bucket rolls back 1st bucket so retry does not double count
  const b1 = {
    bucketTs: '2026-12-12T10:00:00.000Z',
    routeGroup: '/a',
    method: 'GET',
    reqCount: 2,
    err4xxCount: 0,
    err5xxCount: 0,
    latencySumMs: 10,
    latencyMaxMs: 5,
  };
  const b2 = {
    bucketTs: '2026-12-12T10:00:00.000Z',
    routeGroup: '/b',
    method: 'GET',
    reqCount: 1,
    err4xxCount: 0,
    err5xxCount: 0,
    latencySumMs: 5,
    latencyMaxMs: 5,
  };
  let calls = 0;
  const wrappedDb = {
    query: db.query,
    exec: db.exec,
    transaction: async (/** @type {any} */ fn) =>
      db.transaction(async (tx) =>
        fn({
          exec: tx.exec,
          query: async (/** @type {string} */ text, /** @type {any[]} */ params) => {
            calls += 1;
            if (calls === 2) throw new Error('mid-batch failure');
            return tx.query(text, params);
          },
        }),
      ),
  };
  await assert.rejects(
    upsertHttpMetricBuckets(/** @type {any} */ (wrappedDb), [b1, b2]),
    /mid-batch/,
  );
  await upsertHttpMetricBuckets(db, [b1, b2]);
  const { rows: mRows } = await db.query(
    `SELECT route_group, req_count FROM http_metrics_1m ORDER BY route_group ASC`,
  );
  assert.deepEqual(
    mRows.map((r) => ({ route: r.route_group, count: Number(r.req_count) })),
    [
      { route: '/a', count: 2 },
      { route: '/b', count: 1 },
    ],
  );
});

test('dashboard oldestQueuedAgeSec uses queued_at on retry and lab summary 404 returns RFC 9457 problem+json', async (t) => {
  const db = await createTestDb();
  t.after(() => db.close());
  const webStore = await createPostgresWebStore({ db });
  const ta = webStore.findUserByToken('ta1-token');
  const sv1 = webStore.findUserByToken('sv1-token');
  assert.ok(ta && sv1);

  const lab = await webStore.createLab({
    classId: ta.classId,
    title: 'Retry Age Lab',
    statement: 'S',
    tests: [],
    constraints: [],
    createdBy: ta.id,
    now: new Date(),
  });
  const sub = await webStore.createSubmission({
    labId: lab.id,
    studentId: sv1.id,
    sourceCode: 'int main(){}',
    submittedAt: new Date().toISOString(),
  });
  // Job created 120s ago, retried (re-queued) 1s ago
  await db.query(
    `UPDATE jobs
     SET created_at = now() - interval '120 seconds',
         queued_at = now() - interval '1 second'
     WHERE submission_id = $1`,
    [sub.id],
  );

  const dash = await webStore.queryDashboard({
    from: new Date(Date.now() - 15 * 60_000).toISOString(),
    to: new Date().toISOString(),
    labId: lab.id,
  });
  assert.equal(dash.queue.queuedCount, 1);
  assert.ok(
    dash.queue.oldestQueuedAgeSec < 10,
    `oldestQueuedAgeSec was ${dash.queue.oldestQueuedAgeSec}s`,
  );

  const app = createApp({ webStore });
  const srv = await start(app);
  t.after(() => srv.close());

  const loginRes = await fetch(`${srv.base}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token: 'ta1-token' }),
    redirect: 'manual',
  });
  const cookie = loginRes.headers.get('set-cookie')?.split(';')[0] ?? '';

  const notFoundRes = await fetch(`${srv.base}/ops/api/labs/999999/summary`, {
    headers: { cookie },
  });
  assert.equal(notFoundRes.status, 404);
  assert.match(notFoundRes.headers.get('content-type') ?? '', /application\/problem\+json/);
  const problem = /** @type {Record<string, any>} */ (await notFoundRes.json());
  assert.equal(problem.status, 404);
  assert.ok(typeof problem.type === 'string' && problem.type.length > 0);
  assert.ok(typeof problem.title === 'string' && problem.title.length > 0);
  assert.ok(typeof problem.detail === 'string' && problem.detail.includes('999999'));
});
