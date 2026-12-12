import test from 'node:test';
import assert from 'node:assert/strict';

import { runWorker } from '../../src/queue/worker.js';
import { createTestDb, insertSubmission, seedLab } from '../queue/helpers.js';

test('runWorker with concurrency > 1 processes all queued jobs exactly once', async () => {
  const db = await createTestDb();
  const ids = await seedLab(db);
  const subIds = [];
  for (let i = 0; i < 8; i += 1) {
    subIds.push(await insertSubmission(db, ids, `int main() { return ${i}; }`));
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
            constraintId: ids.constraints[0],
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
