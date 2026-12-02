import test from 'node:test';
import assert from 'node:assert/strict';

import { selectReviewQueue } from '../../src/domain/review.js';

/** @param {number} id @param {'pass' | 'violation' | 'unsure'} value */
function verdict(id, value) {
  return {
    id,
    submissionId: id,
    constraintId: 1,
    verdict: value,
    evidence: [],
    decidedBy: /** @type {'model'} */ ('model'),
    unsureReason: null,
    taDecision: null,
  };
}

/** @param {number} count @param {number} [firstId] */
function passes(count, firstId = 1) {
  return Array.from({ length: count }, (_, index) => verdict(firstId + index, 'pass'));
}

/** @param {import('../../src/domain/review.js').Verdict[]} queue */
function sampledIds(queue) {
  return queue
    .filter((entry) => entry.verdict === 'pass')
    .map((entry) => entry.id)
    .sort((a, b) => a - b);
}

test('sample size is ceil(10%) of passes: 11 -> 2, 10 -> 1, 1 -> 1, 0 -> 0', () => {
  /** @type {Array<[number, number]>} */
  const cases = [
    [11, 2],
    [10, 1],
    [1, 1],
    [0, 0],
  ];
  for (const [count, expected] of cases) {
    const queue = selectReviewQueue(passes(count), { seed: 42 });
    assert.equal(queue.length, expected, `${count} passes should sample ${expected}`);
  }
});

test('every violation and unsure is in the queue for any seed', () => {
  const verdicts = [
    verdict(1, 'violation'),
    verdict(2, 'unsure'),
    verdict(3, 'violation'),
    ...passes(25, 100),
  ];

  for (let seed = 0; seed < 50; seed += 1) {
    const ids = selectReviewQueue(verdicts, { seed }).map((entry) => entry.id);
    for (const mustId of [1, 2, 3]) {
      assert.ok(ids.includes(mustId), `seed ${seed} dropped must-review verdict ${mustId}`);
    }
    assert.equal(ids.length, 3 + 3, 'three must-review plus ceil(10% of 25) = 3');
  }
});

test('the same seed and the same verdicts give the same sample', () => {
  const verdicts = passes(40);
  assert.deepEqual(
    sampledIds(selectReviewQueue(verdicts, { seed: 123456 })),
    sampledIds(selectReviewQueue(verdicts, { seed: 123456 })),
  );
});

test('different seeds give different samples, so the seed is used', () => {
  const verdicts = passes(20);
  const samples = new Set();
  for (let seed = 0; seed < 50; seed += 1) {
    samples.add(sampledIds(selectReviewQueue(verdicts, { seed })).join(','));
  }
  assert.ok(samples.size >= 2, `50 seeds produced only ${samples.size} distinct sample(s)`);
});

test('input order does not change the sample', () => {
  const verdicts = [verdict(1, 'unsure'), ...passes(30, 10)];
  assert.deepEqual(
    sampledIds(selectReviewQueue(verdicts, { seed: 7 })),
    sampledIds(selectReviewQueue([...verdicts].reverse(), { seed: 7 })),
  );
});

test('a missing or invalid seed fails closed instead of using a fixed hash', () => {
  const verdicts = passes(10);
  // @ts-expect-error -- the seed is required
  assert.throws(() => selectReviewQueue(verdicts), /seed/);
  // @ts-expect-error -- the seed is required
  assert.throws(() => selectReviewQueue(verdicts, {}), /seed/);
  assert.throws(() => selectReviewQueue(verdicts, { seed: Number.NaN }), /seed/);
  assert.throws(() => selectReviewQueue(verdicts, { seed: 1.5 }), /seed/);
});
