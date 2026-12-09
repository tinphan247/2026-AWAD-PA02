import test from 'node:test';
import assert from 'node:assert/strict';

import { createOpenAiCompatClient } from '../../src/model/openai-compat.js';

const BASE_URL = 'https://api-fit.example.edu.vn/v1';

/**
 * @template T
 * @param {(...args: unknown[]) => Promise<Response>} impl
 * @param {() => Promise<T>} run
 * @returns {Promise<T>}
 */
function withFetch(impl, run) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = /** @type {typeof fetch} */ (/** @type {unknown} */ (impl));
  return run().finally(() => {
    globalThis.fetch = realFetch;
  });
}

/** @param {unknown} body @param {number} [status] */
function jsonResponse(body, status = 200) {
  return /** @type {Response} */ (
    /** @type {unknown} */ ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
    })
  );
}

test('createOpenAiCompatClient: missing baseUrl throws at construction, not at call time', () => {
  assert.throws(() => createOpenAiCompatClient({ baseUrl: '' }));
});

test('callOpenAiCompat: posts chat/completions and maps a successful reply', async () => {
  const callOpenAiCompat = createOpenAiCompatClient({ baseUrl: BASE_URL });
  let capturedUrl = '';
  /** @type {any} */
  let capturedInit = null;

  const result = await withFetch(
    async (url, init) => {
      capturedUrl = String(url);
      capturedInit = init;
      return jsonResponse({
        id: 'chatcmpl-abc',
        choices: [{ message: { role: 'assistant', content: '{"verdict":"pass"}' } }],
        usage: { prompt_tokens: 42, completion_tokens: 7 },
      });
    },
    () =>
      callOpenAiCompat({
        apiKey: 'sk-test',
        model: 'Qwen-27B',
        system: 'sys',
        user: 'usr',
        timeoutMs: 1000,
      }),
  );

  assert.equal(capturedUrl, `${BASE_URL}/chat/completions`);
  assert.equal(capturedInit.headers.authorization, 'Bearer sk-test');
  assert.equal(JSON.parse(capturedInit.body).model, 'Qwen-27B');
  assert.deepEqual(JSON.parse(capturedInit.body).messages, [
    { role: 'system', content: 'sys' },
    { role: 'user', content: 'usr' },
  ]);
  assert.equal(result.text, '{"verdict":"pass"}');
  assert.equal(result.requestId, 'chatcmpl-abc');
  assert.equal(result.tokensIn, 42);
  assert.equal(result.tokensOut, 7);
});

test('callOpenAiCompat: never puts the API key in the URL', async () => {
  const callOpenAiCompat = createOpenAiCompatClient({ baseUrl: BASE_URL });
  let capturedUrl = '';

  await withFetch(
    async (url) => {
      capturedUrl = String(url);
      return jsonResponse({ choices: [{ message: { content: '{}' } }] });
    },
    () =>
      callOpenAiCompat({
        apiKey: 'sk-super-secret',
        model: 'Qwen-27B',
        system: 's',
        user: 'u',
        timeoutMs: 1000,
      }),
  );

  assert.ok(!capturedUrl.includes('sk-super-secret'));
});

test('callOpenAiCompat: missing API key throws before any network call', async () => {
  const callOpenAiCompat = createOpenAiCompatClient({ baseUrl: BASE_URL });
  let called = false;
  await assert.rejects(
    withFetch(
      async () => {
        called = true;
        return jsonResponse({});
      },
      () =>
        callOpenAiCompat({
          apiKey: '',
          model: 'Qwen-27B',
          system: 's',
          user: 'u',
          timeoutMs: 1000,
        }),
    ),
  );
  assert.equal(called, false);
});

test('callOpenAiCompat: a non-2xx status becomes an Error carrying .status', async () => {
  const callOpenAiCompat = createOpenAiCompatClient({ baseUrl: BASE_URL });
  await assert.rejects(
    withFetch(
      async () => jsonResponse({ error: { message: 'rate limit exceeded' } }, 429),
      () =>
        callOpenAiCompat({
          apiKey: 'sk-test',
          model: 'Qwen-27B',
          system: 's',
          user: 'u',
          timeoutMs: 1000,
        }),
    ),
    (/** @type {any} */ error) => error.status === 429 && /rate limit/.test(error.message),
  );
});

test('callOpenAiCompat: an aborted fetch is reported as TIMEOUT', async () => {
  const callOpenAiCompat = createOpenAiCompatClient({ baseUrl: BASE_URL });
  await assert.rejects(
    withFetch(
      async () => {
        const error = new Error('aborted');
        error.name = 'AbortError';
        throw error;
      },
      () =>
        callOpenAiCompat({
          apiKey: 'sk-test',
          model: 'Qwen-27B',
          system: 's',
          user: 'u',
          timeoutMs: 50,
        }),
    ),
    (/** @type {any} */ error) => error.code === 'TIMEOUT',
  );
});

test('callOpenAiCompat: an abort while reading the body is also TIMEOUT, not a parse error', async () => {
  const callOpenAiCompat = createOpenAiCompatClient({ baseUrl: BASE_URL });
  await assert.rejects(
    withFetch(
      async () =>
        /** @type {Response} */ (
          /** @type {unknown} */ ({
            ok: true,
            status: 200,
            json: async () => {
              const error = new Error('aborted');
              error.name = 'AbortError';
              throw error;
            },
          })
        ),
      () =>
        callOpenAiCompat({
          apiKey: 'sk-test',
          model: 'Qwen-27B',
          system: 's',
          user: 'u',
          timeoutMs: 50,
        }),
    ),
    (/** @type {any} */ error) => error.code === 'TIMEOUT',
  );
});

test('callOpenAiCompat: a missing choices array yields empty text rather than throwing', async () => {
  const callOpenAiCompat = createOpenAiCompatClient({ baseUrl: BASE_URL });
  const result = await withFetch(
    async () => jsonResponse({ id: 'x' }),
    () =>
      callOpenAiCompat({
        apiKey: 'sk-test',
        model: 'Qwen-27B',
        system: 's',
        user: 'u',
        timeoutMs: 1000,
      }),
  );
  assert.equal(result.text, '');
});

test('callOpenAiCompat: a null JSON body yields an empty malformed reply without throwing', async () => {
  const callOpenAiCompat = createOpenAiCompatClient({ baseUrl: BASE_URL });
  const result = await withFetch(
    async () => jsonResponse(null),
    () =>
      callOpenAiCompat({
        apiKey: 'sk-test',
        model: 'Qwen-27B',
        system: 's',
        user: 'u',
        timeoutMs: 1000,
      }),
  );
  assert.equal(result.text, '');
  assert.equal(result.requestId, '');
  assert.equal(result.tokensIn, 0);
  assert.equal(result.tokensOut, 0);
});
