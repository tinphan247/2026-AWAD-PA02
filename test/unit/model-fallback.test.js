import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createFallbackClient,
  parseProviderList,
  resolveModelClient,
  withDailyBudget,
  withProvider,
} from '../../src/model/provider.js';
import { spentTodayUsd } from '../../src/model/budget.js';

const REPLY = { text: '{}', requestId: 'r', tokensIn: 1, tokensOut: 1, latencyMs: 1 };

/**
 * @param {number} status
 * @returns {Error & { status: number }}
 */
function httpError(status) {
  return Object.assign(new Error(`HTTP ${status}`), { status });
}

/**
 * A fake provider: records its calls and either answers or throws `outcome`.
 *
 * @param {string} name
 * @param {string} model
 * @param {Error | typeof REPLY} outcome
 */
function fake(name, model, outcome) {
  /** @type {Array<{ apiKey: string, model: string }>} */
  const calls = [];
  return {
    name,
    apiKey: `${name}-key`,
    model,
    calls,
    /** @param {{ apiKey: string, model: string }} input */
    call: async (input) => {
      calls.push(input);
      if (outcome instanceof Error) throw outcome;
      return outcome;
    },
  };
}

/** @param {ReturnType<typeof fake>[]} providers */
function chain(providers) {
  return createFallbackClient(providers);
}

const INPUT = {
  apiKey: 'ignored',
  model: 'ignored',
  system: 's',
  user: 'u',
  timeoutMs: 1000,
};

test('the first provider answers, and the second is never called', async () => {
  const first = fake('gemini', 'gemini-3.1-flash-lite', REPLY);
  const second = fake('fit-ai', 'Qwen-27B', REPLY);
  const reply = await chain([first, second])(INPUT);
  assert.equal(first.calls.length, 1);
  assert.equal(second.calls.length, 0);
  assert.equal(reply.provider, 'gemini');
  assert.equal(reply.model, 'gemini-3.1-flash-lite');
});

test('each provider is called with its own key and model, not the ones passed in', async () => {
  const first = fake('gemini', 'gemini-3.1-flash-lite', REPLY);
  await chain([first])(INPUT);
  assert.equal(first.calls[0]?.apiKey, 'gemini-key');
  assert.equal(first.calls[0]?.model, 'gemini-3.1-flash-lite');
});

test('out of quota (429) moves on to the next provider and reports it', async () => {
  const first = fake('gemini', 'gemini-3.1-flash-lite', httpError(429));
  const second = fake('fit-ai', 'Qwen-27B', REPLY);
  const reply = await chain([first, second])(INPUT);
  assert.equal(second.calls.length, 1);
  assert.equal(reply.provider, 'fit-ai');
  assert.equal(reply.model, 'Qwen-27B');
});

test('overloaded (503) moves on to the next provider', async () => {
  const first = fake('gemini', 'gemini-3.1-flash-lite', httpError(503));
  const second = fake('fit-ai', 'Qwen-27B', REPLY);
  await chain([first, second])(INPUT);
  assert.equal(second.calls.length, 1);
});

test('a bad key (401) is not hidden behind a fallback', async () => {
  const first = fake('gemini', 'gemini-3.1-flash-lite', httpError(401));
  const second = fake('fit-ai', 'Qwen-27B', REPLY);
  await assert.rejects(chain([first, second])(INPUT), { status: 401 });
  assert.equal(second.calls.length, 0);
});

test('a timeout is not retried on the next provider, because the deadline is spent', async () => {
  const timeout = Object.assign(new Error('timeout'), { code: 'TIMEOUT' });
  const first = fake('gemini', 'gemini-3.1-flash-lite', timeout);
  const second = fake('fit-ai', 'Qwen-27B', REPLY);
  await assert.rejects(chain([first, second])(INPUT), { code: 'TIMEOUT' });
  assert.equal(second.calls.length, 0);
});

test('when every provider is out of quota, the last error is thrown', async () => {
  const first = fake('gemini', 'gemini-3.1-flash-lite', httpError(429));
  const second = fake('fit-ai', 'Qwen-27B', httpError(429));
  await assert.rejects(chain([first, second])(INPUT), { status: 429, message: 'HTTP 429' });
  assert.equal(first.calls.length, 1);
  assert.equal(second.calls.length, 1);
});

test('parseProviderList trims, lower-cases and drops empty entries', () => {
  assert.deepEqual(parseProviderList(' Gemini , FIT-AI ,'), ['gemini', 'fit-ai']);
  assert.deepEqual(parseProviderList(''), []);
});

test('a priority list needs a key for every provider it names', () => {
  assert.throws(
    () => resolveModelClient({ provider: 'gemini,fit-ai', env: { GEMINI_API_KEY: 'g' } }),
    /FIT_AI_API_KEY/,
  );
});

test('a priority list reports its first provider key to the pipeline', () => {
  const resolved = resolveModelClient({
    provider: 'gemini,fit-ai',
    env: { GEMINI_API_KEY: 'g', FIT_AI_API_KEY: 'f' },
  });
  assert.equal(resolved.provider, 'gemini,fit-ai');
  assert.equal(resolved.apiKey, 'g');
});

test('a priority list rejects unknown and duplicated providers', () => {
  const env = { GEMINI_API_KEY: 'g', FIT_AI_API_KEY: 'f' };
  assert.throws(() => resolveModelClient({ provider: 'gemini,nope', env }), /unknown provider/);
  assert.throws(() => resolveModelClient({ provider: 'gemini,gemini', env }), /listed twice/);
});

test('a single provider keeps the old behavior: the key comes from MODEL_API_KEY, not the resolver', () => {
  const resolved = resolveModelClient({ provider: 'gemini', env: {} });
  assert.equal(resolved.provider, 'gemini');
  assert.equal(resolved.apiKey, null);
});

test('the daily budget blocks a call once today spend reaches the cap', async () => {
  const calls = [];
  const inner = /** @type {any} */ (
    async (/** @type {any} */ input) => {
      calls.push(input);
      return REPLY;
    }
  );
  const blocked = withDailyBudget(inner, { capUsd: 1.8, spentToday: async () => 1.8 });
  await assert.rejects(blocked(INPUT), { code: 'BUDGET' });
  assert.equal(calls.length, 0);

  const allowed = withDailyBudget(inner, { capUsd: 1.8, spentToday: async () => 1.79 });
  await allowed(INPUT);
  assert.equal(calls.length, 1);
});

test('the daily budget fails closed when today spend cannot be read', async () => {
  const calls = [];
  const inner = /** @type {any} */ (
    async (/** @type {any} */ input) => {
      calls.push(input);
      return REPLY;
    }
  );
  const guarded = withDailyBudget(inner, {
    capUsd: 1.8,
    spentToday: async () => {
      throw new Error('db down');
    },
  });
  await assert.rejects(guarded(INPUT), { code: 'BUDGET' });
  assert.equal(calls.length, 0);
});

test('a budget refusal moves a priority list on to the next provider', async () => {
  const first = fake(
    'gemini',
    'gemini-3.1-flash-lite',
    Object.assign(new Error('x'), { code: 'BUDGET' }),
  );
  const second = fake('fit-ai', 'Qwen-27B', REPLY);
  const reply = await chain([first, second])(INPUT);
  assert.equal(second.calls.length, 1);
  assert.equal(reply.provider, 'fit-ai');
});

test('withProvider tags the reply with the provider and the model that was called', async () => {
  const tagged = withProvider(/** @type {any} */ (async () => REPLY), 'fit-ai');
  const reply = await tagged({ ...INPUT, model: 'Qwen-27B' });
  assert.equal(reply.provider, 'fit-ai');
  assert.equal(reply.model, 'Qwen-27B');
});

test('spentTodayUsd sums this model since 00:00 UTC, which is 07:00 in Vietnam', async () => {
  /** @type {Array<{ sql: string, params: unknown[] }>} */
  const seen = [];
  const db = /** @type {any} */ ({
    query: async (/** @type {string} */ sql, /** @type {unknown[]} */ params) => {
      seen.push({ sql, params });
      return { rows: [{ spent: '0.42' }] };
    },
  });
  const spent = await spentTodayUsd(db, 'Qwen-27B', new Date('2026-12-06T10:30:00.000Z'));
  assert.equal(spent, 0.42);
  assert.equal(seen[0]?.params[0], 'Qwen-27B');
  assert.equal(seen[0]?.params[1], '2026-12-06T00:00:00.000Z');
});
