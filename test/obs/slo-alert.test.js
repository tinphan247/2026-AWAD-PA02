import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { createApp } from '../../src/app.js';
import { createLogger } from '../../src/obs/logger.js';
import { createSloMonitor, evaluateJudgeSlo } from '../../src/obs/slo.js';
import { listHeartbeats, upsertHeartbeat } from '../../src/obs/version.js';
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

/**
 * @param {import('../../src/repo/db.js').Db} db
 * @param {{ labId: number, studentId: number, createdAt: Date, judgedAt?: Date | null, status?: string }} row
 */
async function seedTimedSubmission(
  db,
  { labId, studentId, createdAt, judgedAt = null, status = 'judged' },
) {
  await db.query(
    `INSERT INTO submissions (lab_id, student_id, source_code, status, created_at, judged_at)
     VALUES ($1, $2, 'int main(){}', $3, $4, $5)`,
    [labId, studentId, status, createdAt.toISOString(), judgedAt ? judgedAt.toISOString() : null],
  );
}

test('SLO evaluator handles insufficient_data, 95% boundary, firing deduplication, and auto-resolve', async (t) => {
  const db = await createTestDb();
  t.after(() => db.close());
  const webStore = await createPostgresWebStore({ db });
  const logger = createLogger({
    service: 'worker',
    stream: { write: () => true },
    store: webStore,
  });

  const ta = webStore.findUserByToken('ta1-token');
  const sv1 = webStore.findUserByToken('sv1-token');
  assert.ok(ta && sv1);
  const lab = await webStore.createLab({
    classId: ta.classId,
    title: 'SLO Lab',
    statement: 'S',
    tests: [],
    constraints: [],
    createdBy: ta.id,
    now: new Date(),
  });

  const t0 = Date.parse('2026-12-12T12:00:00.000Z');

  // 0 eligible submissions (only one 20s old -> not yet 60s observed)
  await seedTimedSubmission(db, {
    labId: lab.id,
    studentId: sv1.id,
    createdAt: new Date(t0 - 20_000),
    status: 'queued',
  });
  const emptyRes = await evaluateJudgeSlo(db, { now: () => new Date(t0), logger });
  assert.equal(emptyRes.status, 'insufficient_data');
  assert.equal(emptyRes.sliRatio, null);
  assert.equal(emptyRes.eligibleCount, 0);

  // 19 fast (<= 60s) + 1 slow (75s) -> 19/20 = 0.95 -> OK, no alert
  for (let i = 0; i < 19; i += 1) {
    const cAt = new Date(t0 - 120_000 - i * 1_000);
    await seedTimedSubmission(db, {
      labId: lab.id,
      studentId: sv1.id,
      createdAt: cAt,
      judgedAt: new Date(cAt.getTime() + 15_000),
      status: 'judged',
    });
  }
  const slowAt = new Date(t0 - 180_000);
  await seedTimedSubmission(db, {
    labId: lab.id,
    studentId: sv1.id,
    createdAt: slowAt,
    judgedAt: new Date(slowAt.getTime() + 75_000),
    status: 'judged',
  });

  const okRes = await evaluateJudgeSlo(db, { now: () => new Date(t0), logger });
  assert.equal(okRes.status, 'ok');
  assert.equal(okRes.eligibleCount, 20);
  assert.equal(okRes.goodCount, 19);
  assert.equal(okRes.sliRatio, 0.95);

  // Add 1 error submission in window -> 19/21 < 0.95 -> fires 1 alert & logs matching timestamp
  await seedTimedSubmission(db, {
    labId: lab.id,
    studentId: sv1.id,
    createdAt: new Date(t0 - 190_000),
    status: 'error',
  });
  // Concurrent workers evaluating simultaneously still produce only 1 firing alert
  const fireAt = new Date(t0 + 1_000);
  await Promise.all([
    evaluateJudgeSlo(db, { now: () => fireAt, logger }),
    evaluateJudgeSlo(db, { now: () => fireAt, logger }),
    evaluateJudgeSlo(db, { now: () => new Date(t0 + 2_000), logger }),
  ]);
  const { rows: alertRows } = await db.query('SELECT * FROM slo_alerts ORDER BY id ASC');
  assert.equal(alertRows.length, 1);
  assert.equal(alertRows[0]?.state, 'firing');
  assert.equal(new Date(alertRows[0]?.fired_at).toISOString(), fireAt.toISOString());

  await logger.flush();
  const logs = await webStore.queryOpsLogs({ level: 'error' });
  const fireLogs = logs.filter((/** @type {any} */ l) => l.event === 'slo.alert.fired');
  assert.equal(fireLogs.length, 1);
  assert.equal(fireLogs[0]?.fields.firedAt, fireAt.toISOString());

  // Slide window forward past the slow/error submissions and add a fast one -> auto-resolves
  const later = new Date(t0 + 20 * 60_000);
  await seedTimedSubmission(db, {
    labId: lab.id,
    studentId: sv1.id,
    createdAt: new Date(later.getTime() - 120_000),
    judgedAt: new Date(later.getTime() - 110_000),
    status: 'judged',
  });
  const resolvedRes = await evaluateJudgeSlo(db, { now: () => later, logger });
  assert.equal(resolvedRes.status, 'ok');

  const { rows: afterRows } = await db.query('SELECT state, resolved_at FROM slo_alerts');
  assert.equal(afterRows.length, 1);
  assert.equal(afterRows[0]?.state, 'resolved');
  assert.ok(afterRows[0]?.resolved_at !== null);

  // Check /ops/api/slo is strictly read-only (does not create alerts even if wall clock differs)
  await upsertHeartbeat(db, {
    instanceId: 'worker-1',
    service: 'worker',
    buildSha: 'abc1234',
    startedAt: later,
    seenAt: later,
    meta: { concurrency: 2 },
  });
  const app = createApp({ webStore, db });
  const srv = await start(app);
  t.after(() => srv.close());
  const observerCookie = await login(srv.base, 'observer-token');
  const sloRes = await fetch(`${srv.base}/ops/api/slo`, {
    headers: { cookie: observerCookie },
  });
  assert.equal(sloRes.status, 200);
  /** @type {any} */
  const sloJson = await sloRes.json();
  assert.equal(sloJson.alerts.length, 1);
  assert.ok(sloJson.heartbeats.some((/** @type {any} */ h) => h.instanceId === 'worker-1'));
});

test('SLO monitor evaluates when first job is claimed and stuck, and heartbeat updates started_at on restart', async (t) => {
  const db = await createTestDb();
  t.after(() => db.close());
  const webStore = await createPostgresWebStore({ db });
  const logger = createLogger({
    service: 'worker',
    stream: { write: () => true },
    store: webStore,
  });
  const ta = webStore.findUserByToken('ta1-token');
  const sv = webStore.findUserByToken('sv1-token');
  assert.ok(ta && sv);

  const lab = await webStore.createLab({
    classId: ta.classId,
    title: 'Stuck First Job Lab',
    statement: 'S',
    tests: [],
    constraints: [],
    createdBy: ta.id,
    now: new Date(),
  });

  let nowMs = Date.parse('2026-12-12T14:00:00.000Z');
  const monitor = createSloMonitor({ db, logger, now: () => new Date(nowMs) });

  // Before any job is claimed, tick() is a no-op (0 DB queries)
  assert.equal(await monitor.tick(), null);

  // First job is claimed at t=0 and stays stuck in `judging`
  await seedTimedSubmission(db, {
    labId: lab.id,
    studentId: sv.id,
    createdAt: new Date(nowMs),
    status: 'judging',
  });
  monitor.markActivity();

  // 90s later, job is still stuck -> tick() evaluates and fires SLO alert
  nowMs += 90_000;
  const evalOut = await monitor.tick();
  assert.ok(evalOut);
  assert.equal(evalOut.status, 'breached');

  const { rows: alerts } = await db.query('SELECT state FROM slo_alerts');
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0]?.state, 'firing');

  // Heartbeat updates started_at when same instanceId restarts
  const start1 = new Date('2026-12-12T14:00:00.000Z');
  const start2 = new Date('2026-12-12T14:05:00.000Z');
  await upsertHeartbeat(db, {
    instanceId: 'worker-restart',
    service: 'worker',
    buildSha: 'sha1',
    startedAt: start1,
    seenAt: start1,
  });
  await upsertHeartbeat(db, {
    instanceId: 'worker-restart',
    service: 'worker',
    buildSha: 'sha2',
    startedAt: start2,
    seenAt: start2,
  });
  const hbs = await listHeartbeats(db);
  const hb = hbs.find((h) => h.instanceId === 'worker-restart');
  assert.ok(hb);
  assert.equal(hb.buildSha, 'sha2');
  assert.equal(hb.startedAt, start2.toISOString());
});
