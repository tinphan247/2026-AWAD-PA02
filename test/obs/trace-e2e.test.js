import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { createApp } from '../../src/app.js';
import { createJudge } from '../../src/judge/pipeline.js';
import { createCallRecorder } from '../../src/judge/recorder.js';
import { judgeConstraint } from '../../src/model/judge.js';
import {
  createFallbackClient,
  resolveModelClient,
  withDailyBudget,
  withProvider,
} from '../../src/model/provider.js';
import { createLogger } from '../../src/obs/logger.js';
import { createPostgresTraceStore, createTraceRecorder } from '../../src/obs/trace.js';
import { claimJob, enqueueJob } from '../../src/queue/claim.js';
import { processNextJob } from '../../src/queue/worker.js';
import { PGlite } from '@electric-sql/pglite';
import { migrate } from '../../src/repo/migrate.js';
import { createPostgresWebStore } from '../../src/web/postgres-store.js';
import { createTestDb, insertSubmission, seedLab, sleep } from '../queue/helpers.js';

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

test('trace recorder redacts attributes and classifies timeout vs error spans', async () => {
  /** @type {any[]} */
  const spans = [];
  let tick = 1_000;
  const tracer = createTraceRecorder({
    service: 'worker',
    store: {
      async appendTraceSpan(span) {
        spans.push(span);
      },
    },
    now: () => {
      tick += 25;
      return new Date(tick);
    },
  });

  await assert.rejects(
    tracer.withSpan(
      {
        traceId: 'trace-x',
        submissionId: 10,
        stage: 'model.call',
        attributes: { apiKey: 'AIzaSySecret123456789012345', model: 'gemini-3.1-flash-lite' },
      },
      async () => {
        const err = /** @type {any} */ (new Error('timed out'));
        err.code = 'TIMEOUT';
        throw err;
      },
    ),
    /timed out/,
  );

  assert.equal(spans.length, 1);
  assert.equal(spans[0].status, 'timeout');
  assert.equal(spans[0].durationMs, 25);
  assert.equal(spans[0].attributes.apiKey, '[REDACTED]');
  assert.equal(spans[0].attributes.model, 'gemini-3.1-flash-lite');
});

test('distributed trace spans HTTP submit -> queue.wait -> worker -> sandbox -> hard_rules -> model -> save_verdict', async (t) => {
  const db = await createTestDb();
  t.after(() => db.close());
  const webStore = await createPostgresWebStore({ db });
  const webLogger = createLogger({
    service: 'web',
    stream: { write: () => true },
    store: webStore,
  });
  const webTracer = createTraceRecorder({ service: 'web', store: webStore });
  const workerTracer = createTraceRecorder({
    service: 'worker',
    store: createPostgresTraceStore(db),
  });

  const app = createApp({ webStore, logger: webLogger, tracer: webTracer });
  const srv = await start(app);
  t.after(() => srv.close());

  const ta = webStore.findUserByToken('ta1-token');
  assert.ok(ta);
  const lab = await webStore.createLab({
    classId: ta.classId,
    title: 'Trace Lab',
    statement: 'Sort without std::sort',
    tests: [{ name: '01', input: '1\n', output: '1\n' }],
    constraints: [
      { text: 'Do not call `std::sort`.', deduction: 5 },
      { text: 'Dùng thuật toán ổn định.', deduction: 3 },
    ],
    createdBy: ta.id,
    now: new Date(),
  });

  const svCookie = await login(srv.base, 'sv1-token');
  const submitRes = await fetch(`${srv.base}/student/labs/${lab.id}/submit`, {
    method: 'POST',
    headers: { cookie: svCookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ sourceCode: 'int main() { return 0; }' }),
    redirect: 'manual',
  });
  assert.equal(submitRes.status, 303);
  const submissionId = Number((submitRes.headers.get('location') ?? '').split('/').pop());

  const rules = {
    check: () => ({
      verdict: /** @type {const} */ ('pass'),
      evidence: [],
      decidedBy: /** @type {const} */ ('hard_rule'),
    }),
  };
  const judge = createJudge({
    db,
    rules: /** @type {any} */ (rules),
    apiKey: 'fake-key',
    model: 'gemini-3.1-flash-lite',
    recorder: createCallRecorder({ db }),
    sandbox: async () => ({
      verdict: /** @type {const} */ ('AC'),
      tests: [{ name: '01', verdict: /** @type {const} */ ('AC'), timeMs: 12 }],
      compile: /** @type {const} */ ('ok'),
      killedByHost: false,
      containerName: 'stub',
    }),
    callModel: async () => ({
      text: JSON.stringify({ verdict: 'pass', evidence: [], reason: 'ok' }),
      requestId: 'req-trace-1',
      tokensIn: 120,
      tokensOut: 20,
      latencyMs: 300,
    }),
  });

  const outcome = await processNextJob({
    db,
    workerId: 'worker-trace-1',
    judge,
    tracer: workerTracer,
  });
  assert.equal(outcome, 'done');

  const observerCookie = await login(srv.base, 'observer-token');
  const apiRes = await fetch(`${srv.base}/ops/api/traces/${submissionId}`, {
    headers: { cookie: observerCookie },
  });
  assert.equal(apiRes.status, 200);
  /** @type {{ submissionId: number, traceId: string, spans: Array<{ stage: string, service: string, status: string, attempt: number, attributes: Record<string, any> }> }} */
  const data = /** @type {any} */ (await apiRes.json());
  assert.equal(data.submissionId, submissionId);
  assert.ok(data.traceId);

  const stages = data.spans.map((s) => s.stage);
  for (const expected of [
    'http.submit',
    'queue.wait',
    'worker.job',
    'sandbox.run',
    'hard_rules.check',
    'model.call',
    'db.save_verdict',
  ]) {
    assert.ok(stages.includes(expected), `missing stage ${expected} in ${stages.join(', ')}`);
  }

  const modelSpan = data.spans.find((s) => s.stage === 'model.call');
  assert.ok(modelSpan);
  assert.equal(modelSpan.status, 'ok');
  assert.equal(modelSpan.attributes.model, 'gemini-3.1-flash-lite');
  assert.equal(modelSpan.attributes.tokensIn, 120);
  assert.equal(modelSpan.attributes.tokensOut, 20);

  const htmlRes = await fetch(`${srv.base}/ops/traces/${submissionId}`, {
    headers: { cookie: observerCookie },
  });
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.match(html, /http\.submit/);
  assert.match(html, /db\.save_verdict/);

  assert.equal(
    (await fetch(`${srv.base}/ops/traces/${submissionId}`, { headers: { cookie: svCookie } }))
      .status,
    403,
  );
});

test('trace records retry attempts, skipped CE calls, and failed/timeout model_calls', async (t) => {
  const db = await createTestDb();
  t.after(() => db.close());
  const webStore = await createPostgresWebStore({ db });
  const workerTracer = createTraceRecorder({
    service: 'worker',
    store: createPostgresTraceStore(db),
  });

  const ta = webStore.findUserByToken('ta1-token');
  assert.ok(ta);
  const lab = await webStore.createLab({
    classId: ta.classId,
    title: 'Retry & Timeout Lab',
    statement: 'Check',
    tests: [],
    constraints: [{ text: 'Dùng thuật toán ổn định.', deduction: 3 }],
    createdBy: ta.id,
    now: new Date(),
  });
  const student = webStore.findUserByToken('sv1-token');
  assert.ok(student);

  // Case 1: retry on attempt 1, succeed with timeout model call on attempt 2
  const sub1 = await webStore.createSubmission({
    labId: lab.id,
    studentId: student.id,
    sourceCode: 'int main() { return 0; }',
    submittedAt: new Date().toISOString(),
    traceId: 'trace-retry-1',
  });

  let callCount = 0;
  const rules = {
    check: () => ({
      verdict: /** @type {const} */ ('pass'),
      evidence: [],
      decidedBy: /** @type {const} */ ('hard_rule'),
    }),
  };
  const judge = createJudge({
    db,
    rules: /** @type {any} */ (rules),
    apiKey: 'fake-key',
    model: 'gemini-3.1-flash-lite',
    timeoutMs: 30,
    recorder: createCallRecorder({ db }),
    sandbox: async () => {
      callCount += 1;
      if (callCount === 1) throw new Error('sandbox transient failure');
      return {
        verdict: /** @type {const} */ ('AC'),
        tests: [],
        compile: /** @type {const} */ ('ok'),
        killedByHost: false,
        containerName: 'stub',
      };
    },
    callModel: async () => {
      const err = /** @type {any} */ (new Error('deadline exceeded'));
      err.code = 'TIMEOUT';
      throw err;
    },
  });

  assert.equal(await processNextJob({ db, workerId: 'w1', judge, tracer: workerTracer }), 'retry');
  assert.equal(await processNextJob({ db, workerId: 'w1', judge, tracer: workerTracer }), 'done');

  /** @type {Array<{ attempt: number, stage: string, status: string }>} */
  const spans1 = await webStore.queryTraceSpans({ submissionId: sub1.id });
  assert.ok(
    spans1.some((s) => s.attempt === 1 && s.stage === 'worker.job' && s.status === 'error'),
  );
  assert.ok(spans1.some((s) => s.attempt === 2 && s.stage === 'worker.job' && s.status === 'ok'));
  assert.ok(
    spans1.some((s) => s.attempt === 2 && s.stage === 'model.call' && s.status === 'timeout'),
  );

  const { rows: mcRows } = await db.query(
    'SELECT outcome, cost_usd, error_code, attempt FROM model_calls WHERE submission_id = $1',
    [sub1.id],
  );
  assert.equal(mcRows.length, 1);
  assert.equal(mcRows[0]?.outcome, 'timeout');
  assert.equal(Number(mcRows[0]?.cost_usd), 0);
  assert.equal(mcRows[0]?.error_code, 'TIMEOUT');
  assert.equal(Number(mcRows[0]?.attempt), 2);

  // Case 2: CE submission skips model call and records skipped span
  const sub2 = await webStore.createSubmission({
    labId: lab.id,
    studentId: student.id,
    sourceCode: 'broken c++',
    submittedAt: new Date().toISOString(),
    traceId: 'trace-ce-2',
  });
  const ceJudge = createJudge({
    db,
    rules: /** @type {any} */ (rules),
    apiKey: 'fake-key',
    model: 'gemini-3.1-flash-lite',
    recorder: createCallRecorder({ db }),
    sandbox: async () => ({
      verdict: /** @type {const} */ ('CE'),
      tests: [],
      compile: /** @type {const} */ ('error'),
      killedByHost: false,
      containerName: 'stub',
    }),
  });
  assert.equal(
    await processNextJob({ db, workerId: 'w1', judge: ceJudge, tracer: workerTracer }),
    'done',
  );

  /** @type {Array<{ stage: string, status: string, attributes: Record<string, any> }>} */
  const spans2 = await webStore.queryTraceSpans({ submissionId: sub2.id });
  const skipSpan = spans2.find((s) => s.stage === 'model.call');
  assert.ok(skipSpan);
  assert.equal(skipSpan.status, 'skipped');
  assert.equal(skipSpan.attributes.skipReason, 'compile_error');
});

test('trace records failed primary provider attempt + fallback success and resets queue wait on retry', async (t) => {
  const db = await createTestDb();
  t.after(() => db.close());
  const webStore = await createPostgresWebStore({ db });
  const workerTracer = createTraceRecorder({
    service: 'worker',
    store: createPostgresTraceStore(db),
  });

  const ta = webStore.findUserByToken('ta1-token');
  const sv = webStore.findUserByToken('sv1-token');
  assert.ok(ta && sv);
  const lab = await webStore.createLab({
    classId: ta.classId,
    title: 'Fallback Trace Lab',
    statement: 'S',
    tests: [],
    constraints: [{ text: 'Dùng thuật toán ổn định.', deduction: 3 }],
    createdBy: ta.id,
    now: new Date(),
  });
  const sub = await webStore.createSubmission({
    labId: lab.id,
    studentId: sv.id,
    sourceCode: 'int main(){ return 0; }',
    submittedAt: new Date().toISOString(),
    traceId: 'trace-fallback-1',
  });

  await db.query(
    `UPDATE jobs SET created_at = now() - interval '120 seconds', queued_at = now() - interval '120 seconds' WHERE submission_id = $1`,
    [sub.id],
  );

  const rules = {
    check: () => ({
      verdict: /** @type {const} */ ('pass'),
      evidence: [],
      decidedBy: /** @type {const} */ ('hard_rule'),
    }),
  };

  const failJudge = createJudge({
    db,
    rules: /** @type {any} */ (rules),
    apiKey: 'k',
    model: 'Qwen-27B',
    sandbox: async () => {
      throw new Error('transient');
    },
  });
  assert.equal(
    await processNextJob({ db, workerId: 'w1', judge: failJudge, tracer: workerTracer }),
    'retry',
  );

  const fallbackClient = createFallbackClient([
    {
      name: 'fit-ai',
      apiKey: 'fit-k',
      model: 'Qwen-27B',
      call: withProvider(async () => {
        throw Object.assign(new Error('rate limited'), { status: 429 });
      }, 'fit-ai'),
    },
    {
      name: 'gemini',
      apiKey: 'gem-k',
      model: 'gemini-3.1-flash-lite',
      call: withProvider(
        async () => ({
          text: JSON.stringify({ verdict: 'pass', evidence: [], reason: 'ok' }),
          requestId: 'req-gem-ok',
          tokensIn: 100,
          tokensOut: 15,
          latencyMs: 250,
        }),
        'gemini',
      ),
    },
  ]);

  const okJudge = createJudge({
    db,
    rules: /** @type {any} */ (rules),
    apiKey: 'k',
    model: 'Qwen-27B',
    recorder: createCallRecorder({ db }),
    sandbox: async () => ({
      verdict: /** @type {const} */ ('AC'),
      tests: [],
      compile: /** @type {const} */ ('ok'),
      killedByHost: false,
      containerName: 'stub',
    }),
    callModel: fallbackClient,
  });
  assert.equal(
    await processNextJob({ db, workerId: 'w1', judge: okJudge, tracer: workerTracer }),
    'done',
  );

  const { rows: mcRows } = await db.query(
    'SELECT provider, model, outcome, error_code, cost_usd FROM model_calls WHERE submission_id = $1 ORDER BY id ASC',
    [sub.id],
  );
  assert.equal(mcRows.length, 2);
  assert.equal(mcRows[0]?.provider, 'fit-ai');
  assert.equal(mcRows[0]?.outcome, 'error');
  assert.equal(mcRows[0]?.error_code, 'HTTP_429');
  assert.equal(Number(mcRows[0]?.cost_usd), 0);
  assert.equal(mcRows[1]?.provider, 'gemini');
  assert.equal(mcRows[1]?.outcome, 'answered');

  /** @type {Array<{ attempt: number, stage: string, status: string, durationMs: number, attributes: Record<string, any> }>} */
  const spans = await webStore.queryTraceSpans({ submissionId: sub.id });
  const providerAttemptSpan = spans.find((s) => s.stage === 'model.provider_attempt');
  assert.ok(providerAttemptSpan);
  assert.equal(providerAttemptSpan.status, 'error');
  assert.equal(providerAttemptSpan.attributes.provider, 'fit-ai');

  const wait1 = spans.find((s) => s.stage === 'queue.wait' && s.attempt === 1);
  const wait2 = spans.find((s) => s.stage === 'queue.wait' && s.attempt === 2);
  assert.ok(wait1 && wait2);
  assert.ok(wait1.durationMs >= 100_000);
  assert.ok(wait2.durationMs < 10_000, `retry queue.wait was ${wait2.durationMs}ms`);
});

test('migration 009 backfills queued_at on DBs that already applied legacy 005', async (t) => {
  const { readFile } = await import('node:fs/promises');
  const pg = new PGlite();
  /** @type {import('../../src/repo/db.js').Db & { exec: (sql: string) => Promise<void>, close: () => Promise<void> }} */
  const db = {
    query: async (text, params) => pg.query(text, params),
    exec: async (sql) => {
      await pg.exec(sql);
    },
    transaction: async (fn) => pg.transaction(fn),
    close: () => pg.close(),
  };
  t.after(() => db.close());

  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name       text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  for (const name of [
    '001_init.sql',
    '002_compile_error_reason.sql',
    '003_lab_sample_seed.sql',
    '004_observability.sql',
    '005_trace_spans.sql',
  ]) {
    const sql = await readFile(new URL(`../../db/migrations/${name}`, import.meta.url), 'utf8');
    await db.exec(sql);
    await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
  }

  const ids = await seedLab(db);
  const subId = await insertSubmission(db, ids);
  await enqueueJob(db, subId);

  const applied = await migrate(db);
  assert.ok(applied.includes('009_jobs_queued_at.sql'));

  const claimed = await claimJob(db, 'w1');
  assert.ok(claimed);
  assert.ok(claimed.queuedAt);
});

test('claimJob resets queuedAt to expired lease_until when reclaiming a dead lease', async (t) => {
  const db = await createTestDb();
  t.after(() => db.close());
  const ids = await seedLab(db);
  const subId = await insertSubmission(db, ids);
  await enqueueJob(db, subId);
  await db.query(
    `UPDATE jobs SET queued_at = now() - interval '120 seconds' WHERE submission_id = $1`,
    [subId],
  );

  const first = await claimJob(db, 'w1', { leaseMs: 30, maxAttempts: 2 });
  assert.ok(first);
  await sleep(60);

  const reclaimed = await claimJob(db, 'w2', { leaseMs: 1000, maxAttempts: 2 });
  assert.ok(reclaimed && reclaimed.queuedAt && reclaimed.claimedAt);
  assert.equal(reclaimed.attempts, 2);
  const waitMs = new Date(reclaimed.claimedAt).getTime() - new Date(reclaimed.queuedAt).getTime();
  assert.ok(waitMs < 5000, `reclaimed queue.wait was ${waitMs}ms`);
});

test('judgeConstraint never invokes fallback provider after deadline expires in onAttempt', async () => {
  let fallbackCalled = false;
  const client = createFallbackClient([
    {
      name: 'fit-ai',
      apiKey: 'k1',
      model: 'Qwen-27B',
      call: async () => {
        throw Object.assign(new Error('rate limited'), { status: 429 });
      },
    },
    {
      name: 'gemini',
      apiKey: 'k2',
      model: 'gemini-3.1-flash-lite',
      call: async () => {
        fallbackCalled = true;
        return {
          text: JSON.stringify({ verdict: 'pass', evidence: [] }),
          requestId: 'r-fb',
          tokensIn: 10,
          tokensOut: 5,
          latencyMs: 1,
        };
      },
    },
  ]);

  const result = await judgeConstraint({
    submissionId: 1,
    statement: 'sort',
    constraint: { id: 1, text: 'no std::sort' },
    sourceCode: 'int main(){}',
    apiKey: 'k',
    model: 'Qwen-27B',
    timeoutMs: 30,
    callModel: client,
    callLog: {
      record: async () => {},
      recordFailure: async () => {
        await sleep(80);
      },
    },
  });

  await sleep(100);
  assert.equal(result.verdict, 'unsure');
  assert.equal(result.unsureReason, 'timeout');
  assert.equal(fallbackCalled, false);
});

test('local BUDGET rejection is excluded from model_calls and fallback timeout attributes active provider', async () => {
  /** @type {Array<{ provider: string, model: string, outcome: string, errorCode: string }>} */
  const failures = [];
  /** @type {Array<{ provider: string, model: string, outcome: string, errorCode: string }>} */
  const attempts = [];

  const budgetClient = createFallbackClient([
    {
      name: 'fit-ai',
      apiKey: 'k1',
      model: 'Qwen-27B',
      call: withDailyBudget(
        async () => ({
          text: JSON.stringify({ verdict: 'pass', evidence: [] }),
          requestId: 'r-p',
          tokensIn: 10,
          tokensOut: 5,
          latencyMs: 1,
        }),
        {
          capUsd: 1,
          spentToday: async () => 1,
        },
      ),
    },
    {
      name: 'gemini',
      apiKey: 'k2',
      model: 'gemini-3.1-flash-lite',
      call: async () => ({
        text: JSON.stringify({ verdict: 'pass', evidence: [] }),
        requestId: 'r-g',
        tokensIn: 10,
        tokensOut: 5,
        latencyMs: 1,
      }),
    },
  ]);

  const okRes = await judgeConstraint({
    submissionId: 1,
    statement: 'sort',
    constraint: { id: 1, text: 'no std::sort' },
    sourceCode: 'int main(){}',
    apiKey: 'k',
    model: 'Qwen-27B',
    callModel: budgetClient,
    callLog: {
      record: async () => {},
      recordFailure: async (f) => {
        failures.push(f);
      },
    },
    onProviderAttempt: (a) => {
      attempts.push(a);
    },
  });
  assert.equal(okRes.verdict, 'pass');
  assert.equal(failures.length, 0);
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0]?.outcome, 'skipped');
  assert.equal(attempts[0]?.errorCode, 'BUDGET');

  // Case B: fit-ai 429 -> gemini hangs past deadline => timeout attributes gemini
  /** @type {Array<{ provider: string, model: string, outcome: string, errorCode: string }>} */
  const timeoutFailures = [];
  const timeoutClient = createFallbackClient([
    {
      name: 'fit-ai',
      apiKey: 'k1',
      model: 'Qwen-27B',
      call: async () => {
        throw Object.assign(new Error('rate limited'), { status: 429 });
      },
    },
    {
      name: 'gemini',
      apiKey: 'k2',
      model: 'gemini-3.1-flash-lite',
      call: async () => {
        await sleep(120);
        return {
          text: JSON.stringify({ verdict: 'pass', evidence: [] }),
          requestId: 'r-to',
          tokensIn: 10,
          tokensOut: 5,
          latencyMs: 120,
        };
      },
    },
  ]);

  const toRes = await judgeConstraint({
    submissionId: 2,
    statement: 'sort',
    constraint: { id: 1, text: 'no std::sort' },
    sourceCode: 'int main(){}',
    apiKey: 'k',
    model: 'Qwen-27B',
    timeoutMs: 30,
    callModel: timeoutClient,
    callLog: {
      record: async () => {},
      recordFailure: async (f) => {
        timeoutFailures.push(f);
      },
    },
  });
  assert.equal(toRes.unsureReason, 'timeout');
  assert.equal(timeoutFailures.length, 2);
  assert.equal(timeoutFailures[0]?.provider, 'fit-ai');
  assert.equal(timeoutFailures[0]?.errorCode, 'HTTP_429');
  assert.equal(timeoutFailures[1]?.provider, 'gemini');
  assert.equal(timeoutFailures[1]?.model, 'gemini-3.1-flash-lite');
  assert.equal(timeoutFailures[1]?.outcome, 'timeout');
});

test('slow withDailyBudget lookup past deadline never starts model request and slow onAttempt never duplicates model_calls', async () => {
  // 1. Slow spentToday() past deadline never starts underlying model call
  let modelStarted = false;
  const slowBudgetClient = createFallbackClient([
    {
      name: 'gemini',
      apiKey: 'k1',
      model: 'gemini-3.1-flash-lite',
      call: async () => {
        throw Object.assign(new Error('rate limited'), { status: 429 });
      },
    },
    {
      name: 'fit-ai',
      apiKey: 'k2',
      model: 'Qwen-27B',
      call: withDailyBudget(
        async () => {
          modelStarted = true;
          return {
            text: JSON.stringify({ verdict: 'pass', evidence: [] }),
            requestId: 'r-late',
            tokensIn: 10,
            tokensOut: 5,
            latencyMs: 1,
          };
        },
        {
          capUsd: 1,
          spentToday: async () => {
            await sleep(90);
            return 0;
          },
        },
      ),
    },
  ]);

  const budgetTimeoutRes = await judgeConstraint({
    submissionId: 10,
    statement: 'sort',
    constraint: { id: 1, text: 'no std::sort' },
    sourceCode: 'int main(){}',
    apiKey: 'k',
    model: 'gemini-3.1-flash-lite',
    timeoutMs: 30,
    callModel: slowBudgetClient,
  });
  await sleep(110);
  assert.equal(budgetTimeoutRes.unsureReason, 'timeout');
  assert.equal(modelStarted, false);

  // 2. Slow onAttempt past deadline records only 1 failure for fit-ai, never a duplicate timeout
  /** @type {Array<{ provider: string, outcome: string, errorCode: string }>} */
  const singleFailures = [];
  const slowAttemptClient = createFallbackClient([
    {
      name: 'fit-ai',
      apiKey: 'k1',
      model: 'Qwen-27B',
      call: async () => {
        throw Object.assign(new Error('rate limited'), { status: 429 });
      },
    },
    {
      name: 'gemini',
      apiKey: 'k2',
      model: 'gemini-3.1-flash-lite',
      call: async () => ({
        text: JSON.stringify({ verdict: 'pass', evidence: [] }),
        requestId: 'r-never',
        tokensIn: 10,
        tokensOut: 5,
        latencyMs: 1,
      }),
    },
  ]);

  const attemptTimeoutRes = await judgeConstraint({
    submissionId: 11,
    statement: 'sort',
    constraint: { id: 1, text: 'no std::sort' },
    sourceCode: 'int main(){}',
    apiKey: 'k',
    model: 'Qwen-27B',
    timeoutMs: 30,
    callModel: slowAttemptClient,
    callLog: {
      record: async () => {},
      recordFailure: async (f) => {
        await sleep(60);
        singleFailures.push(f);
      },
    },
  });
  await sleep(90);
  assert.equal(attemptTimeoutRes.unsureReason, 'timeout');
  assert.equal(singleFailures.length, 1);
  assert.equal(singleFailures[0]?.provider, 'fit-ai');
  assert.equal(singleFailures[0]?.outcome, 'error');
  assert.equal(singleFailures[0]?.errorCode, 'HTTP_429');
});

test('single-provider gemini attributes provider = gemini on HTTP error and timeout', async (t) => {
  const { callModel, model } = resolveModelClient({ provider: 'gemini' });
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  /** @type {Array<{ provider: string, model: string, outcome: string, errorCode: string }>} */
  const failures = [];

  globalThis.fetch = async () =>
    new Response(JSON.stringify({ error: { message: 'quota exceeded' } }), {
      status: 429,
      headers: { 'content-type': 'application/json' },
    });

  const httpRes = await judgeConstraint({
    submissionId: 20,
    statement: 'sort',
    constraint: { id: 1, text: 'no std::sort' },
    sourceCode: 'int main(){}',
    apiKey: 'fake-key',
    model,
    callModel,
    callLog: {
      record: async () => {},
      recordFailure: async (f) => {
        failures.push(f);
      },
    },
  });
  assert.equal(httpRes.unsureReason, 'model_error');
  assert.equal(failures.length, 1);
  assert.equal(failures[0]?.provider, 'gemini');
  assert.equal(failures[0]?.errorCode, 'HTTP_429');

  globalThis.fetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });

  const toRes = await judgeConstraint({
    submissionId: 21,
    statement: 'sort',
    constraint: { id: 1, text: 'no std::sort' },
    sourceCode: 'int main(){}',
    apiKey: 'fake-key',
    model,
    timeoutMs: 25,
    callModel,
    callLog: {
      record: async () => {},
      recordFailure: async (f) => {
        failures.push(f);
      },
    },
  });
  assert.equal(toRes.unsureReason, 'timeout');
  assert.equal(failures.length, 2);
  assert.equal(failures[1]?.provider, 'gemini');
  assert.equal(failures[1]?.outcome, 'timeout');
});

test('budget lookup timeout records 0 model_calls and single-provider fit-ai timeout always attributes fit-ai', async (t) => {
  const originalFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  // 1. Single-provider fit-ai with slow budget lookup past deadline -> 0 model_calls, 0 HTTP calls
  let httpCalled = false;
  globalThis.fetch = async () => {
    httpCalled = true;
    return new Response('{}', { status: 200 });
  };
  const { callModel: fitBudgetClient, model: fitModel } = resolveModelClient({
    provider: 'fit-ai',
    dailyBudget: {
      capUsd: 1,
      spentToday: async () => {
        await sleep(80);
        return 0;
      },
    },
  });
  /** @type {Array<{ provider: string, outcome: string, errorCode: string }>} */
  const budgetOnlyFailures = [];
  const res1 = await judgeConstraint({
    submissionId: 30,
    statement: 'sort',
    constraint: { id: 1, text: 'no std::sort' },
    sourceCode: 'int main(){}',
    apiKey: 'fake-key',
    model: fitModel,
    timeoutMs: 25,
    callModel: fitBudgetClient,
    callLog: {
      record: async () => {},
      recordFailure: async (f) => {
        budgetOnlyFailures.push(f);
      },
    },
  });
  await sleep(90);
  assert.equal(res1.unsureReason, 'timeout');
  assert.equal(httpCalled, false);
  assert.equal(budgetOnlyFailures.length, 0);

  // 2. Fallback gemini 429 -> fit-ai budget lookup timeout -> exactly 1 model_call (gemini HTTP_429)
  const fallbackBudgetClient = createFallbackClient([
    {
      name: 'gemini',
      apiKey: 'k1',
      model: 'gemini-3.1-flash-lite',
      call: async () => {
        throw Object.assign(new Error('rate limited'), { status: 429 });
      },
    },
    {
      name: 'fit-ai',
      apiKey: 'k2',
      model: 'Qwen-27B',
      call: withDailyBudget(
        async () => {
          httpCalled = true;
          return {
            text: JSON.stringify({ verdict: 'pass', evidence: [] }),
            requestId: 'r-never',
            tokensIn: 10,
            tokensOut: 5,
            latencyMs: 1,
          };
        },
        {
          capUsd: 1,
          spentToday: async () => {
            await sleep(80);
            return 0;
          },
        },
      ),
    },
  ]);
  /** @type {Array<{ provider: string, outcome: string, errorCode: string }>} */
  const fbFailures = [];
  const res2 = await judgeConstraint({
    submissionId: 31,
    statement: 'sort',
    constraint: { id: 1, text: 'no std::sort' },
    sourceCode: 'int main(){}',
    apiKey: 'fake-key',
    model: 'gemini-3.1-flash-lite',
    timeoutMs: 25,
    callModel: fallbackBudgetClient,
    callLog: {
      record: async () => {},
      recordFailure: async (f) => {
        fbFailures.push(f);
      },
    },
  });
  await sleep(90);
  assert.equal(res2.unsureReason, 'timeout');
  assert.equal(httpCalled, false);
  assert.equal(fbFailures.length, 1);
  assert.equal(fbFailures[0]?.provider, 'gemini');
  assert.equal(fbFailures[0]?.errorCode, 'HTTP_429');

  // 3. Single-provider fit-ai HTTP request timeout -> 10/10 times attributes provider = fit-ai
  const { callModel: fitTimeoutClient } = resolveModelClient({ provider: 'fit-ai' });
  globalThis.fetch = (_url, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        const err = new Error('aborted');
        err.name = 'AbortError';
        reject(err);
      });
    });

  for (let i = 0; i < 5; i += 1) {
    /** @type {Array<{ provider: string, outcome: string }>} */
    const fitFailures = [];
    const res3 = await judgeConstraint({
      submissionId: 40 + i,
      statement: 'sort',
      constraint: { id: 1, text: 'no std::sort' },
      sourceCode: 'int main(){}',
      apiKey: 'fake-key',
      model: fitModel,
      timeoutMs: 15,
      callModel: fitTimeoutClient,
      callLog: {
        record: async () => {},
        recordFailure: async (f) => {
          fitFailures.push(f);
        },
      },
    });
    assert.equal(res3.unsureReason, 'timeout');
    assert.equal(fitFailures.length, 1);
    assert.equal(fitFailures[0]?.provider, 'fit-ai');
    assert.equal(fitFailures[0]?.outcome, 'timeout');
  }
});
