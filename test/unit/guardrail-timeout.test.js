import test from 'node:test';
import assert from 'node:assert/strict';

import { callGemini } from '../../src/model/gemini.js';
import { judgeConstraint } from '../../src/model/judge.js';

// Guardrail 3 (timeout): a model call that does not answer within `timeoutMs`
// ends as `unsure` with reason `timeout`, whatever the client does. The judge
// enforces the deadline itself, so a client that ignores `timeoutMs` (or hangs)
// cannot stall the worker. The model is faked, so no network.

const SOURCE = ['#include <algorithm>', 'int main() {', '  sort(a, a + n);', '}'].join('\n');
const CONSTRAINT = { id: 2, text: 'Do not call `std::sort`.' };

const GOOD_REPLY = JSON.stringify({
  verdict: 'violation',
  evidence: [{ line: 3, text: 'sort(a, a + n);' }],
  reason: 'calls sort',
});

/** An unref'd sleep for fake clients, so a lost race never keeps the process alive. */
function sleep(/** @type {number} */ ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms).unref();
  });
}

/** A normal sleep for the test body, which must keep the event loop running. */
function wait(/** @type {number} */ ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** @param {import('../../src/model/judge.js').CallModel} callModel @param {number} timeoutMs */
function judgeWith(callModel, timeoutMs) {
  return judgeConstraint({
    submissionId: 1,
    statement: 'Sort the array.',
    constraint: CONSTRAINT,
    sourceCode: SOURCE,
    apiKey: 'test-key',
    model: 'fake-model',
    timeoutMs,
    callModel,
  });
}

test('timeout guardrail: a client that ignores timeoutMs and answers late is unsure', async () => {
  const started = Date.now();
  const result = await judgeWith(async () => {
    await sleep(2_000);
    return { text: GOOD_REPLY, requestId: 'late', tokensIn: 1, tokensOut: 1, latencyMs: 2_000 };
  }, 50);

  assert.equal(result.verdict, 'unsure');
  assert.equal(result.unsureReason, 'timeout');
  assert.deepEqual(result.evidence, []);
  assert.equal(result.decidedBy, 'fallback');
  assert.equal(result.call, null);
  assert.ok(Date.now() - started < 1_000, 'the judge must not wait for the slow client');
});

test('timeout guardrail: a client that never answers is unsure', async () => {
  const result = await judgeWith(() => new Promise(() => {}), 50);
  assert.equal(result.verdict, 'unsure');
  assert.equal(result.unsureReason, 'timeout');
});

test('timeout guardrail: a late reply is never used, even when it would be a violation', async () => {
  const result = await judgeWith(async () => {
    await sleep(200);
    return { text: GOOD_REPLY, requestId: 'late', tokensIn: 1, tokensOut: 1, latencyMs: 200 };
  }, 20);
  assert.equal(result.verdict, 'unsure');
  assert.equal(result.unsureReason, 'timeout');
});

test('timeout guardrail: a late failure after the deadline does not become an unhandled rejection', async () => {
  /** @type {unknown[]} */
  const unhandled = [];
  const onUnhandled = (/** @type {unknown} */ reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const result = await judgeWith(async () => {
      await sleep(80);
      throw new Error('boom after the deadline');
    }, 20);
    assert.equal(result.unsureReason, 'timeout');
    await wait(200);
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('timeout guardrail: a reply inside the deadline is still accepted', async () => {
  const result = await judgeWith(async () => {
    await sleep(10);
    return { text: GOOD_REPLY, requestId: 'ok', tokensIn: 1, tokensOut: 1, latencyMs: 10 };
  }, 1_000);
  assert.equal(result.verdict, 'violation');
  assert.equal(result.unsureReason, null);
});

test('timeout guardrail: a client that throws TIMEOUT itself is still unsure with timeout', async () => {
  const result = await judgeWith(async () => {
    const error = /** @type {any} */ (new Error('client timeout'));
    error.code = 'TIMEOUT';
    throw error;
  }, 1_000);
  assert.equal(result.unsureReason, 'timeout');
});

test('timeout guardrail: callGemini reports an abort while reading the body as TIMEOUT', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = /** @type {typeof fetch} */ (
    async () =>
      /** @type {Response} */ (
        /** @type {unknown} */ ({
          ok: true,
          status: 200,
          headers: new Headers(),
          json: async () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            throw error;
          },
        })
      )
  );
  try {
    await assert.rejects(
      callGemini({
        apiKey: 'test-key',
        model: 'fake-model',
        system: 's',
        user: 'u',
        timeoutMs: 50,
      }),
      (/** @type {any} */ error) => error.code === 'TIMEOUT',
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});
