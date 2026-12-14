import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { createApp } from '../../src/app.js';
import { createJudge } from '../../src/judge/pipeline.js';
import { createCallRecorder } from '../../src/judge/recorder.js';
import { createLogger } from '../../src/obs/logger.js';
import { createFallbackClient, withProvider } from '../../src/model/provider.js';
import { createPostgresTraceStore, createTraceRecorder } from '../../src/obs/trace.js';
import { processNextJob } from '../../src/queue/worker.js';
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
