import test from 'node:test';
import assert from 'node:assert/strict';

import { createJudge } from '../../src/judge/pipeline.js';
import { createCallRecorder } from '../../src/judge/recorder.js';
import { enqueueJob } from '../../src/queue/claim.js';
import { runWorker } from '../../src/queue/worker.js';
import { createTestDb, insertSubmission, seedLab } from '../queue/helpers.js';

test('runWorker with concurrency > 1 processes all queued jobs exactly once', async () => {
  const db = await createTestDb();
  const ids = await seedLab(db);
  const subIds = [];
  for (let i = 0; i < 8; i += 1) {
    const subId = await insertSubmission(db, ids);
    await enqueueJob(db, subId);
    subIds.push(subId);
  }

  /** @type {number[]} */
  const judgedIds = [];
  const controller = new AbortController();

  const workerPromise = runWorker({
    db,
    workerId: 'worker-conc',
    concurrency: 3,
    pollIntervalMs: 10,
    maxIdleDelayMs: 20,
    signal: controller.signal,
    judge: async (submission) => {
      judgedIds.push(submission.id);
      if (judgedIds.length === subIds.length) {
        setTimeout(() => controller.abort(), 40);
      }
      return {
        judgeVerdict: 'AC',
        testResults: [{ name: '01', verdict: 'AC' }],
        verdicts: [
          {
            constraintId: Number(ids.constraints[0]),
            verdict: 'pass',
            evidence: [],
            decidedBy: 'hard_rule',
            unsureReason: null,
          },
        ],
      };
    },
  });

  await workerPromise;

  assert.equal(judgedIds.length, 8);
  assert.equal(new Set(judgedIds).size, 8);

  const { rows: jobRows } = await db.query(
    "SELECT COUNT(*)::int AS cnt FROM jobs WHERE status = 'done'",
  );
  assert.equal(Number(jobRows[0]?.cnt), 8);
  await db.close();
});

test('concurrent worker lanes serialize lab cost-cap checks so spend cannot exceed cap', async () => {
  const db = await createTestDb();
  const ids = await seedLab(db);
  // Set cap to $0.0005; one call with 1000/1000 tokens on gemini-2.5-flash costs > $0.0005
  await db.query('UPDATE labs SET cost_cap_usd = 0.0005 WHERE id = $1', [ids.lab]);

  const sub1 = await insertSubmission(db, ids);
  const sub2 = await insertSubmission(db, ids);
  await enqueueJob(db, sub1);
  await enqueueJob(db, sub2);

  let modelInvocations = 0;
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
    model: 'gemini-2.5-flash',
    recorder: createCallRecorder({ db }),
    sandbox: async () => ({
      verdict: /** @type {const} */ ('AC'),
      tests: [],
      compile: /** @type {const} */ ('ok'),
      killedByHost: false,
      containerName: 'stub',
    }),
    callModel: async () => {
      modelInvocations += 1;
      await new Promise((r) => setTimeout(r, 30));
      return {
        text: JSON.stringify({ verdict: 'pass', evidence: [], reason: 'ok' }),
        requestId: `req-${modelInvocations}`,
        tokensIn: 1000,
        tokensOut: 1000,
        latencyMs: 30,
      };
    },
  });

  const controller = new AbortController();
  let doneCount = 0;
  await runWorker({
    db,
    workerId: 'worker-cap-race',
    concurrency: 2,
    pollIntervalMs: 10,
    maxIdleDelayMs: 20,
    signal: controller.signal,
    judge,
    onJobProcessed: () => {
      doneCount += 1;
      if (doneCount >= 2) controller.abort();
    },
  });

  assert.equal(modelInvocations, 1, 'second concurrent lane must be blocked by cost cap');
  const { rows: capVerdicts } = await db.query(
    `SELECT unsure_reason FROM verdicts WHERE unsure_reason = 'cost_cap'`,
  );
  assert.equal(capVerdicts.length, 1);
  await db.close();
});
