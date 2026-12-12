import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/obs/logger.js';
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

test('ops logs: correlate web submit and worker job by submissionId without leaking source or PII', async (t) => {
  const db = await createTestDb();
  t.after(() => db.close());
  const webStore = await createPostgresWebStore({ db });
  const webLogger = createLogger({
    service: 'web',
    stream: { write: () => true },
    store: webStore,
  });
  const workerLogger = createLogger({
    service: 'worker',
    stream: { write: () => true },
    store: webStore,
  });

  const app = createApp({ webStore, logger: webLogger });
  const srv = await start(app);
  t.after(() => srv.close());

  const ta = webStore.findUserByToken('ta1-token');
  assert.ok(ta);
  const lab = await webStore.createLab({
    classId: ta.classId,
    title: 'Obs Lab',
    statement: 'Sort numbers',
    tests: [{ name: '01', input: '1\n', output: '1\n' }],
    constraints: [{ text: 'Do not call `std::sort`.', deduction: 5 }],
    createdBy: ta.id,
    now: new Date(),
  });

  const svCookie = await login(srv.base, 'sv1-token');
  const secretSource = '// 23120372@student.hcmus.edu.vn\nint uniqueSecretMarker = 999;';
  const submitRes = await fetch(`${srv.base}/student/labs/${lab.id}/submit`, {
    method: 'POST',
    headers: {
      cookie: svCookie,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ sourceCode: secretSource }),
    redirect: 'manual',
  });
  assert.equal(submitRes.status, 303);
  const location = submitRes.headers.get('location') ?? '';
  const submissionId = Number(location.split('/').pop());
  assert.ok(Number.isInteger(submissionId) && submissionId > 0);

  const outcome = await processNextJob({
    db,
    workerId: 'worker-obs-test',
    logger: workerLogger,
    judge: async () => ({
      judgeVerdict: 'AC',
      testResults: [{ name: '01', verdict: 'AC' }],
      verdicts: [],
    }),
  });
  assert.equal(outcome, 'done');

  await webLogger.flush();
  await workerLogger.flush();

  const observerCookie = await login(srv.base, 'observer-token');
  const homeRes = await fetch(`${srv.base}/`, {
    headers: { cookie: observerCookie },
    redirect: 'manual',
  });
  assert.equal(homeRes.status, 303);
  assert.equal(homeRes.headers.get('location'), '/ops/logs');

  const apiRes = await fetch(`${srv.base}/ops/api/logs?submissionId=${submissionId}`, {
    headers: { cookie: observerCookie },
  });
  assert.equal(apiRes.status, 200);
  /** @type {{ logs: Array<{ service: string, event: string, traceId: string | null }> }} */
  const payload = /** @type {any} */ (await apiRes.json());
  assert.ok(Array.isArray(payload.logs));
  assert.ok(
    payload.logs.some((entry) => entry.service === 'web' && entry.event === 'submission.received'),
  );
  assert.ok(
    payload.logs.some((entry) => entry.service === 'worker' && entry.event === 'job.claimed'),
  );
  assert.ok(
    payload.logs.some((entry) => entry.service === 'worker' && entry.event === 'job.completed'),
  );

  const traceIds = new Set(payload.logs.map((entry) => entry.traceId).filter(Boolean));
  assert.equal(traceIds.size, 1);

  const rawJson = JSON.stringify(payload);
  assert.doesNotMatch(rawJson, /uniqueSecretMarker/);
  assert.doesNotMatch(rawJson, /23120372@student\.hcmus\.edu\.vn/);

  const htmlRes = await fetch(`${srv.base}/ops/logs?submissionId=${submissionId}`, {
    headers: { cookie: observerCookie },
  });
  assert.equal(htmlRes.status, 200);
  const html = await htmlRes.text();
  assert.match(html, /submission\.received/);
  assert.match(html, /job\.completed/);
});

test('ops logs: observer is read-only and students/guests are blocked', async (t) => {
  const app = createApp();
  const srv = await start(app);
  t.after(() => srv.close());

  const guestApi = await fetch(`${srv.base}/ops/api/logs`);
  assert.equal(guestApi.status, 401);

  const guestPage = await fetch(`${srv.base}/ops/logs`, { redirect: 'manual' });
  assert.equal(guestPage.status, 303);
  assert.equal(guestPage.headers.get('location'), '/');

  const svCookie = await login(srv.base, 'sv1-token');
  assert.equal(
    (await fetch(`${srv.base}/ops/logs`, { headers: { cookie: svCookie } })).status,
    403,
  );
  assert.equal(
    (await fetch(`${srv.base}/ops/api/logs`, { headers: { cookie: svCookie } })).status,
    403,
  );

  const observerCookie = await login(srv.base, 'observer-token');
  assert.equal(
    (await fetch(`${srv.base}/student`, { headers: { cookie: observerCookie } })).status,
    403,
  );
  assert.equal(
    (await fetch(`${srv.base}/ta`, { headers: { cookie: observerCookie } })).status,
    403,
  );
  assert.equal(
    (
      await fetch(`${srv.base}/ops/logs`, {
        method: 'POST',
        headers: { cookie: observerCookie },
      })
    ).status,
    405,
  );
});
