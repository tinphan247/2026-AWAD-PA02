// PA#4 criterion 2: the held-out run must finish inside 30 minutes and lose
// as few pairs as possible to transient model errors. These tests use a fake
// model only; nothing here opens a network connection.

import test from 'node:test';
import assert from 'node:assert/strict';

import { createModelSemantic } from '../../src/checker/model-semantic.js';

const REPLY = {
  text: JSON.stringify({ verdict: 'pass', evidence: [], reason: 'fine' }),
  requestId: 'req',
  tokensIn: 10,
  tokensOut: 2,
  latencyMs: 1,
};

/** @param {number} status */
function httpError(status) {
  return Object.assign(new Error(`HTTP ${status}`), { status });
}

function timeoutError() {
  return Object.assign(new Error('callGemini: timeout'), { code: 'TIMEOUT' });
}

const INPUT = {
  statement: 'Sort the array.',
  constraint: { id: 'C2', text: 'Sort it yourself.' },
  source: 'int main() {}\n',
  solution: 'sort-merge/s01',
};

/** @param {number} ms */
const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('a retry delay longer than the call timeout does not turn the retried call into a timeout', async () => {
  // PA#3 dev run: the 429 retry waited 20 s inside a 20 s call deadline, so
  // every retried pair ended as `unsure: timeout`. The wait must not count.
  let calls = 0;
  const semantic = createModelSemantic({
    apiKey: 'test-key',
    model: 'gemini-3.1-flash-lite',
    timeoutMs: 50,
    maxRetries: 1,
    retryDelayMs: 120,
    sleep: realSleep,
    callModel: async () => {
      calls += 1;
      if (calls === 1) throw httpError(429);
      return REPLY;
    },
  });

  const result = await semantic(INPUT);

  assert.equal(result.verdict, 'pass');
  assert.equal(calls, 2);
});

test('waiting for the pacing slot does not count against the call timeout', async () => {
  const semantic = createModelSemantic({
    apiKey: 'test-key',
    model: 'gemini-3.1-flash-lite',
    timeoutMs: 50,
    minIntervalMs: 120,
    sleep: realSleep,
    callModel: async () => REPLY,
  });

  const first = await semantic(INPUT);
  const second = await semantic(INPUT);

  assert.equal(first.verdict, 'pass');
  assert.equal(second.verdict, 'pass');
});

test('an overloaded model (HTTP 503) is retried', async () => {
  let calls = 0;
  const semantic = createModelSemantic({
    apiKey: 'test-key',
    model: 'gemini-3.1-flash-lite',
    maxRetries: 2,
    retryDelayMs: 1,
    sleep: async () => {},
    callModel: async () => {
      calls += 1;
      if (calls === 1) throw httpError(503);
      return REPLY;
    },
  });

  const result = await semantic(INPUT);

  assert.equal(result.verdict, 'pass');
  assert.equal(calls, 2);
});

test('a timed-out call is retried', async () => {
  let calls = 0;
  const semantic = createModelSemantic({
    apiKey: 'test-key',
    model: 'gemini-3.1-flash-lite',
    maxRetries: 2,
    retryDelayMs: 1,
    sleep: async () => {},
    callModel: async () => {
      calls += 1;
      if (calls === 1) throw timeoutError();
      return REPLY;
    },
  });

  const result = await semantic(INPUT);

  assert.equal(result.verdict, 'pass');
  assert.equal(calls, 2);
});

test('a client error (HTTP 400, wrong model name or key) is not retried and the reason is kept', async () => {
  let calls = 0;
  const semantic = createModelSemantic({
    apiKey: 'test-key',
    model: 'gemini-3.1-flash-lite',
    maxRetries: 3,
    retryDelayMs: 1,
    sleep: async () => {},
    callModel: async () => {
      calls += 1;
      throw httpError(400);
    },
  });

  const result = await semantic(INPUT);

  assert.equal(result.verdict, 'unsure');
  assert.equal(result.unsureReason, 'model_error');
  assert.equal(calls, 1);
});

test('once the run budget is spent, a pair is unsure with reason deadline and the model is not called', async () => {
  let clock = 0;
  let calls = 0;
  const semantic = createModelSemantic({
    apiKey: 'test-key',
    model: 'gemini-3.1-flash-lite',
    budgetMs: 10_000,
    clock: () => clock,
    sleep: async () => {},
    callModel: async () => {
      calls += 1;
      clock += 6_000;
      return REPLY;
    },
  });

  const first = await semantic(INPUT);
  const second = await semantic(INPUT);
  const third = await semantic(INPUT);

  assert.equal(first.verdict, 'pass');
  assert.equal(second.verdict, 'pass');
  assert.equal(third.verdict, 'unsure');
  assert.equal(third.unsureReason, 'deadline');
  assert.deepEqual(third.evidence, []);
  assert.equal(calls, 2);
});

test('a pacing slot that falls after the budget is not waited for', async () => {
  let clock = 0;
  const waits = /** @type {number[]} */ ([]);
  const semantic = createModelSemantic({
    apiKey: 'test-key',
    model: 'gemini-3.1-flash-lite',
    budgetMs: 5_000,
    minIntervalMs: 7_000,
    clock: () => clock,
    sleep: async (ms) => {
      waits.push(ms);
      clock += ms;
    },
    callModel: async () => REPLY,
  });

  await semantic(INPUT);
  const second = await semantic(INPUT);

  assert.equal(second.verdict, 'unsure');
  assert.equal(second.unsureReason, 'deadline');
  assert.deepEqual(waits, []);
});

test('a retry that would start after the budget gives up as deadline', async () => {
  let clock = 0;
  let calls = 0;
  const semantic = createModelSemantic({
    apiKey: 'test-key',
    model: 'gemini-3.1-flash-lite',
    budgetMs: 5_000,
    maxRetries: 3,
    retryDelayMs: 10_000,
    clock: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
    callModel: async () => {
      calls += 1;
      throw httpError(429);
    },
  });

  const result = await semantic(INPUT);

  assert.equal(result.verdict, 'unsure');
  assert.equal(result.unsureReason, 'deadline');
  assert.equal(calls, 1);
});

test('concurrent calls each reserve their own pacing slot', async () => {
  // Three pairs start at once (the dataset runs them in parallel). Each must
  // get its own slot, 7 s apart, not all wait 7 s and fire together.
  const waits = /** @type {number[]} */ ([]);
  const semantic = createModelSemantic({
    apiKey: 'test-key',
    model: 'gemini-3.1-flash-lite',
    minIntervalMs: 7_000,
    clock: () => 1_000,
    sleep: async (ms) => void waits.push(ms),
    callModel: async () => REPLY,
  });

  await Promise.all([semantic(INPUT), semantic(INPUT), semantic(INPUT)]);

  assert.deepEqual(
    waits.sort((a, b) => a - b),
    [7_000, 14_000],
  );
});
