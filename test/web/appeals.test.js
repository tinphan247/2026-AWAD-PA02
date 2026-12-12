import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { createApp } from '../../src/app.js';

import { createWebStore } from '../../src/web/store.js';
import { createPostgresWebStore } from '../../src/web/postgres-store.js';
import { createTestDb } from '../queue/helpers.js';

const now = new Date('2026-12-12T04:00:00Z');
/** @param {ReturnType<typeof createWebStore>} store */
async function seed(store) {
  const ta = store.findUserByToken('ta1-token');
  const sv = store.findUserByToken('sv1-token');
  assert.ok(ta?.classId && sv);
  const lab = await store.createLab({
    classId: ta.classId,
    title: 'Lab',
    statement: 'Test',
    tests: [],
    constraints: [
      { text: 'A', deduction: 8 },
      { text: 'B', deduction: 4 },
    ],
    createdBy: ta.id,
    now,
  });
  const sub = await store.createSubmission({
    labId: lab.id,
    studentId: sv.id,
    sourceCode: 'example',
    submittedAt: now.toISOString(),
  });
  sub.status = 'judged';
  sub.judgeVerdict = 'AC';
  for (const c of lab.constraints) {
    const v = await store.addVerdict({
      submissionId: sub.id,
      constraintId: c.id,
      verdict: 'violation',
      decidedBy: 'hard_rule',
    });
    await store.decideVerdict(v.id, 'violation', [{ line: 1, text: 'example' }], {
      actorId: ta.id,
      decidedAt: now.toISOString(),
      reason: 'Confirmed on line 1.',
    });
  }
  const [a, b] = lab.constraints;
  assert.ok(a && b);
  return { lab, sub, ta, a, b };
}

for (const postgres of [false, true]) {
  test(
    (postgres ? 'Postgres' : 'Memory') +
      ' serializes decisions, recomputes capped marks and preserves a rejection after a correction',
    async (t) => {
      const db = postgres ? await createTestDb() : null;
      if (db) t.after(() => db.close());
      /** @type {ReturnType<typeof createWebStore>} */
      const store = db ? await createPostgresWebStore({ db }) : createWebStore();
      const { sub, lab, ta, a, b } = await seed(store);
      if (db)
        await db.query("UPDATE submissions SET status='judged',judge_verdict='AC' WHERE id=$1", [
          sub.id,
        ]);
      await store.publishLab(lab.id, now.toISOString());
      const [verdict] = await store.listVerdictsForSubmission(sub.id);
      assert.ok(verdict);
      assert.equal(await store.decideVerdict(verdict.id, 'pass', []), null);
      assert.equal((await store.reviewReasons(sub.id)).get(verdict.id), 'Confirmed on line 1.');
      const input = {
        submissionId: sub.id,
        constraintId: a.id,
        createdAt: now.toISOString(),
        explanation: 'I implemented this.',
      };
      const first = await store.createAppeal(input);
      assert.ok(first);
      assert.equal(await store.createAppeal(input), null);
      const second = await store.createAppeal({ ...input, constraintId: b.id });
      assert.ok(second);
      const decision = {
        action: /** @type {const} */ ('accepted'),
        actorId: ta.id,
        reason: 'Verified.',
        decidedAt: now.toISOString(),
      };
      if (db) {
        await assert.rejects(async () =>
          store.decideAppeal(second.id, { ...decision, actorId: -1 }),
        );
        assert.deepEqual((await store.findAppeal(second.id))?.events, []);
      }
      const results = await Promise.all([
        store.decideAppeal(second.id, decision),
        store.decideAppeal(second.id, decision),
      ]);
      assert.deepEqual(results.filter(Boolean), [{ ...decision, before: 0, after: 2 }]);
      assert.equal(
        (await store.decideAppeal(first.id, { ...decision, action: 'rejected' }))?.after,
        2,
      );
      assert.equal(await store.decideAppeal(first.id, decision), null);
      assert.equal(
        (await store.decideAppeal(first.id, { ...decision, action: 'corrected' }))?.after,
        10,
      );
      assert.equal(await store.decideAppeal(first.id, { ...decision, action: 'corrected' }), null);
      /** @type {ReturnType<typeof createWebStore>} */
      const reopened = db ? await createPostgresWebStore({ db }) : store;
      assert.deepEqual(
        (await reopened.findAppeal(first.id))?.events.map((e) => [e.action, e.before, e.after]),
        [
          ['rejected', 2, 2],
          ['corrected', 2, 10],
        ],
      );
      assert.equal((await reopened.listLabAppeals(lab.id)).length, 2);
    },
  );
}

test('appeals enforce ownership before publication, one request per deduction and exactly seven days', async (t) => {
  const store = createWebStore();
  const { lab, sub, a, b } = await seed(store);
  let time = now.getTime();
  const app = createApp({ webStore: store, clock: { now: () => new Date(time) } });
  const server = createServer(app.handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  const base = 'http://127.0.0.1:' + addr.port;
  const path = '/student/submissions/' + sub.id + '/appeals';
  /** @param {string} route @param {string} token @param {Record<string,string>} body @param {number} status @param {string} [error] */
  async function post(route, token, body, status, error) {
    const res = await fetch(base + route, {
      method: 'POST',
      headers: { cookie: 'leetkob_session=' + token },
      body: new URLSearchParams(body),
      redirect: 'manual',
    });
    assert.equal(res.status, status);
    const data = /** @type {Record<string,string|number>} */ (await res.json());
    if (error) {
      assert.equal(res.headers.get('content-type'), 'application/problem+json');
      assert.equal(data.type, 'https://leetkob.example/problems/' + error);
      assert.equal(data.status, status);
    }
    return data;
  }
  const form = { constraintId: String(a.id), explanation: 'I did not use that algorithm.' };
  const sv = 'sv1-token',
    ta = 'ta1-token';
  await post(path, '', form, 401, 'unauthorized');
  await post(path, 'sv2-token', form, 403, 'forbidden');
  await post(path, sv, form, 409, 'lab-not-published');
  store.publishLab(lab.id, now.toISOString());
  await post(path, sv, { ...form, explanation: '   ' }, 422, 'explanation-required');
  await post(path, sv, { ...form, constraintId: '900' }, 422, 'not-appealable');
  assert.deepEqual(store.listAppeals(sub.id), []);
  const created = await post(path, sv, form, 201);
  assert.equal(created.status, 'pending');
  const decision = '/ta/appeals/' + created.id + '/decision';
  const reject = { decision: 'rejected', reason: 'See line one.' };
  await post(decision, sv, reject, 403, 'forbidden');
  await post(decision, 'ta2-token', reject, 403, 'forbidden');
  await post(decision, ta, { ...reject, reason: ' ' }, 422, 'reason-required');
  await post(decision, ta, { ...reject, decision: 'corrected' }, 422, 'invalid-decision');
  const rejected = await post(decision, ta, reject, 200);
  assert.equal(rejected.before, rejected.after);
  await post(decision, ta, reject, 409, 'appeal-already-decided');
  await post(path, sv, form, 409, 'appeal-exists');
  await post(path, 'sv2-token', form, 403, 'forbidden');
  time += 7 * 86400000 - 1;
  const second = await post(path, sv, { ...form, constraintId: String(b.id) }, 201);
  time++;
  await post(path, sv, form, 409, 'appeal-window-closed');
  const accepted = await post(
    '/ta/appeals/' + second.id + '/decision',
    ta,
    { decision: 'accepted', reason: 'Confirmed.' },
    200,
  );
  assert.equal(accepted.after, 2);
  assert.equal(store.listAppeals(sub.id).length, 2);
});
