import assert from 'node:assert/strict';
import test from 'node:test';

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
    await store.decideVerdict(v.id, 'violation', [{ line: 1, text: 'example' }]);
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
