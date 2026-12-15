/**
 * Generic OpenAI-compatible chat-completions client (PA#4: a second model
 * provider next to Gemini — e.g. HCMUS's FIT-AI gateway, which serves
 * Qwen-27B behind an endpoint that speaks the OpenAI `/chat/completions`
 * wire format: https://www.fit.hcmus.edu.vn/llm-services/).
 *
 * This file only shapes one HTTP request/response; it never decides a
 * verdict or touches a mark (that stays in `judge.js`, provider-agnostic).
 * `judgeConstraint()`'s cost-cap check, anonymisation and evidence
 * verification run the same way whichever client is injected as `callModel`.
 *
 * Unlike `callGemini`, which puts the key in the URL query string, the key
 * here travels only in the `Authorization` header, so it never appears in a
 * logged URL or `requestId`.
 *
 * The API key is read from the environment on the worker only; it is never
 * passed into the sandbox (brief, minimum 9), matching `gemini.js`.
 */

const DEFAULT_TIMEOUT_MS = 20_000;
// Comfortably under the FIT-AI student model's 4,000-token output cap — a
// verdict + a handful of evidence lines never needs more than this.
const DEFAULT_MAX_TOKENS = 1024;

/**
 * @param {{ baseUrl: string }} options
 * @returns {import('./judge.js').CallModel}
 */
export function createOpenAiCompatClient({ baseUrl }) {
  if (!baseUrl) throw new Error('createOpenAiCompatClient: missing baseUrl');
  const url = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;

  /**
   * @param {{
   *   apiKey: string,
   *   model: string,
   *   system: string,
   *   user: string,
   *   responseSchema?: unknown,
   *   timeoutMs?: number,
   *   signal?: AbortSignal,
   *   deadlineMs?: number,
   * }} input
   * @returns {Promise<{ text: string, requestId: string, tokensIn: number, tokensOut: number, latencyMs: number }>}
   */
  return async function callOpenAiCompat(input) {
    const {
      apiKey,
      model,
      system,
      user,
      timeoutMs = DEFAULT_TIMEOUT_MS,
      signal,
      deadlineMs,
    } = input;

    if (!apiKey) throw new Error('callOpenAiCompat: missing API key');

    const remainingMs =
      typeof deadlineMs === 'number' ? Math.min(timeoutMs, deadlineMs - Date.now()) : timeoutMs;
    if (signal?.aborted || remainingMs <= 0) {
      const e = /** @type {any} */ (new Error('callOpenAiCompat: timeout'));
      e.code = 'TIMEOUT';
      throw e;
    }

    const body = {
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      temperature: 0,
      max_tokens: DEFAULT_MAX_TOKENS,
      // responseSchema (Gemini's structured-output param) has no equivalent
      // the gateway is documented to honour; json_object mode is the portable
      // part. Shape is still enforced downstream by `validateVerdictOutput`
      // (schema_invalid -> unsure), the same guardrail Gemini goes through.
      response_format: { type: 'json_object' },
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), remainingMs);
    const fetchSignal = signal ? AbortSignal.any([controller.signal, signal]) : controller.signal;
    const start = Date.now();

    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: fetchSignal,
      });
    } catch (error) {
      clearTimeout(timer);
      const err = /** @type {any} */ (error);
      if (err && (err.name === 'AbortError' || signal?.aborted)) {
        const e = /** @type {any} */ (new Error('callOpenAiCompat: timeout'));
        e.code = 'TIMEOUT';
        throw e;
      }
      throw error;
    }

    const latencyMs = Date.now() - start;

    let payload;
    try {
      payload = /** @type {any} */ (await response.json());
    } catch (error) {
      clearTimeout(timer);
      // The deadline also covers reading the body: an abort here is a
      // timeout, not a malformed reply (same contract as callGemini).
      if (/** @type {any} */ (error)?.name === 'AbortError') {
        const e = /** @type {any} */ (new Error('callOpenAiCompat: timeout'));
        e.code = 'TIMEOUT';
        throw e;
      }
      throw new Error(`callOpenAiCompat: non-JSON response (status ${response.status})`);
    }
    clearTimeout(timer);

    if (!response.ok) {
      const apiError = payload && payload.error;
      const message =
        apiError && typeof apiError === 'object' && typeof apiError.message === 'string'
          ? apiError.message
          : typeof apiError === 'string'
            ? apiError
            : `HTTP ${response.status}`;
      const e = /** @type {any} */ (new Error(`callOpenAiCompat: ${message}`));
      e.status = response.status;
      throw e;
    }

    const choice = payload && Array.isArray(payload.choices) ? payload.choices[0] : undefined;
    const text =
      choice && choice.message && typeof choice.message.content === 'string'
        ? choice.message.content
        : '';

    const usage = payload?.usage ?? {};
    return {
      text,
      requestId: typeof payload?.id === 'string' ? payload.id : '',
      tokensIn: Number(usage.prompt_tokens ?? 0),
      tokensOut: Number(usage.completion_tokens ?? 0),
      latencyMs,
    };
  };
}
