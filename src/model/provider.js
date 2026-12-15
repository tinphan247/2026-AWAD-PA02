/**
 * Picks which model client `judgeConstraint` calls, by `MODEL_PROVIDER`
 * (PA#4: a second provider next to Gemini, e.g. HCMUS's FIT-AI gateway).
 *
 * Both entry points that make real model calls — `worker/index.js` and
 * `bin/check.mjs` — call this instead of importing `callGemini` directly, so
 * the provider choice lives in one place and both stay in sync. Nothing here
 * changes `judgeConstraint`'s guardrails (cost cap, anonymisation, timeout,
 * schema and evidence checks): every provider is just a different
 * `{ apiKey, model, system, user, responseSchema, timeoutMs } -> reply`
 * function plugged into the same pipeline.
 *
 * `MODEL_PROVIDER` may also list several providers in priority order, e.g.
 * `gemini,fit-ai`. The first one answers; the next one is tried only when the
 * previous one is out of quota (HTTP 429) or overloaded (HTTP 503). Any other
 * failure (bad key, bad request, timeout, schema) is not retried elsewhere, so
 * a configuration error is never hidden behind a fallback. Each provider in a
 * list needs its own key: `GEMINI_API_KEY` and `FIT_AI_API_KEY`.
 */

import { callGemini } from './gemini.js';
import { createOpenAiCompatClient } from './openai-compat.js';

/** The FIT-AI gateway documented at https://www.fit.hcmus.edu.vn/llm-services/. */
export const FIT_AI_BASE_URL = 'https://api-fit.hcmus.edu.vn/v1';

/** @type {ReadonlySet<string>} */
const OPENAI_COMPAT_PROVIDERS = new Set(['openai-compat', 'fit-ai']);

/** @typedef {{ keyEnv: string, modelEnv: string, defaultModel: string }} ProviderSettings */
/**
 * Per-provider settings used when a priority list is configured.
 * @type {Readonly<Record<string, ProviderSettings> & { gemini: ProviderSettings, 'fit-ai': ProviderSettings }>}
 */
const LIST_PROVIDERS = Object.freeze({
  gemini: {
    keyEnv: 'GEMINI_API_KEY',
    modelEnv: 'GEMINI_MODEL',
    defaultModel: 'gemini-3.1-flash-lite',
  },
  'fit-ai': { keyEnv: 'FIT_AI_API_KEY', modelEnv: 'FIT_AI_MODEL', defaultModel: 'Qwen-27B' },
});

/** HTTP statuses that mean "try the next provider". */
const FALLBACK_STATUSES = new Set([429, 503]);

/**
 * Daily spending limit for the FIT-AI key. The gateway allows 2 USD per day per
 * student key, reset at 07:00 Vietnam time; `spentToday(model)` returns what
 * this worker has already spent on that model since the last reset.
 *
 * @typedef {{ capUsd: number, spentToday: (model: string) => Promise<number> }} DailyBudget
 */

/**
 * Tag each reply with the provider and model that answered, so the call log
 * and the `provider` column are right for every path, not only the fallback.
 *
 * @param {import('./judge.js').CallModel} call
 * @param {string} name
 * @returns {import('./judge.js').CallModel}
 */
export function withProvider(call, name) {
  return async (input) => {
    if (typeof (/** @type {any} */ (input).onProviderStart) === 'function') {
      /** @type {any} */ (input).onProviderStart({ provider: name, model: input.model });
    }
    try {
      const reply = await call(input);
      return { ...reply, provider: name, model: input.model };
    } catch (error) {
      if (error && typeof error === 'object') {
        const err = /** @type {any} */ (error);
        err.provider ??= name;
        err.model ??= input.model;
      }
      throw error;
    }
  };
}

/**
 * Best-effort guard: refuse when today's recorded spend has reached the cap.
 * Parallel calls can pass this read before either result has been recorded, so
 * the configured headroom is important near the gateway limit.
 * The refusal carries `code = 'BUDGET'` so a priority list can move on to the
 * next provider. Fails closed: a spend that cannot be read is treated as spent.
 *
 * @param {import('./judge.js').CallModel} call
 * @param {DailyBudget} budget
 * @returns {import('./judge.js').CallModel}
 */
export function withDailyBudget(call, budget) {
  return async (input) => {
    if (typeof (/** @type {any} */ (input).onBudgetCheckStart) === 'function') {
      /** @type {any} */ (input).onBudgetCheckStart();
    }
    if (isDeadlineExceeded(input)) {
      const timeoutErr = /** @type {any} */ (new Error('model call exceeded its deadline'));
      timeoutErr.code = 'TIMEOUT';
      timeoutErr.model = input.model;
      throw timeoutErr;
    }
    let spent;
    try {
      spent = await budget.spentToday(input.model);
    } catch {
      spent = Number.POSITIVE_INFINITY;
    }
    if (isDeadlineExceeded(input)) {
      const timeoutErr = /** @type {any} */ (new Error('model call exceeded its deadline'));
      timeoutErr.code = 'TIMEOUT';
      timeoutErr.model = input.model;
      throw timeoutErr;
    }
    if (!(spent < budget.capUsd)) {
      throw Object.assign(new Error('daily budget reached'), { code: 'BUDGET' });
    }
    if (typeof (/** @type {any} */ (input).onExternalStart) === 'function') {
      /** @type {any} */ (input).onExternalStart();
    }
    return call(input);
  };
}

/**
 * @typedef {{
 *   name: string,
 *   apiKey: string,
 *   model: string,
 *   call: import('./judge.js').CallModel,
 * }} ProviderClient
 */

/**
 * @param {any} input
 * @returns {boolean}
 */
function isDeadlineExceeded(input) {
  return Boolean(
    input?.signal?.aborted ||
    (typeof input?.deadlineMs === 'number' && Date.now() >= input.deadlineMs),
  );
}

/**
 * Try each client in order. Returns the first successful reply, tagged with
 * the provider and model that actually answered, so the call log records the
 * right model and cost. Only quota or overload errors move on to the next
 * client; anything else is rethrown at once.
 *
 * @param {ProviderClient[]} clients
 * @returns {import('./judge.js').CallModel}
 */
export function createFallbackClient(clients) {
  if (clients.length === 0) throw new Error('createFallbackClient: no providers');

  return async function callWithFallback(input) {
    /** @type {unknown} */
    let lastError = null;
    for (let i = 0; i < clients.length; i += 1) {
      const client = /** @type {ProviderClient} */ (clients[i]);
      if (isDeadlineExceeded(input)) {
        const timeoutErr = /** @type {any} */ (new Error('model call exceeded its deadline'));
        timeoutErr.code = 'TIMEOUT';
        timeoutErr.provider = client.name;
        timeoutErr.model = client.model;
        throw timeoutErr;
      }
      if (typeof (/** @type {any} */ (input).onProviderStart) === 'function') {
        /** @type {any} */ (input).onProviderStart({ provider: client.name, model: client.model });
      }
      const startedMs = Date.now();
      try {
        const reply = await client.call({ ...input, apiKey: client.apiKey, model: client.model });
        return { ...reply, provider: client.name, model: client.model };
      } catch (error) {
        lastError = error;
        if (error && typeof error === 'object') {
          const err = /** @type {any} */ (error);
          err.provider ??= client.name;
          err.model ??= client.model;
        }
        const status = /** @type {any} */ (error)?.status;
        const code = /** @type {any} */ (error)?.code;
        const willFallback =
          i + 1 < clients.length && (FALLBACK_STATUSES.has(status) || code === 'BUDGET');
        if (willFallback && typeof (/** @type {any} */ (input).onAttempt) === 'function') {
          await /** @type {any} */ (input).onAttempt({
            provider: client.name,
            model: client.model,
            outcome: code === 'TIMEOUT' ? 'timeout' : code === 'BUDGET' ? 'skipped' : 'error',
            errorCode: String(code ?? (status ? `HTTP_${status}` : 'model_error')),
            latencyMs: Math.max(0, Date.now() - startedMs),
          });
        }
        if (!FALLBACK_STATUSES.has(status) && code !== 'BUDGET') throw error;
      }
    }
    throw lastError;
  };
}

/**
 * @param {string} provider the raw `MODEL_PROVIDER` value
 * @returns {string[]} lower-cased, trimmed names, without empty entries
 */
export function parseProviderList(provider) {
  return provider
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter((name) => name !== '');
}

/**
 * Prefer the first non-empty key, treating blank `.env` entries as unset.
 * @param {...(string | undefined)} values
 * @returns {string | null}
 */
function firstConfiguredKey(...values) {
  return values.find((value) => value !== undefined && value.trim() !== '') ?? null;
}

/**
 * @param {{ provider?: string, baseUrl?: string, env?: NodeJS.ProcessEnv, dailyBudget?: DailyBudget | null }} [options]
 * @returns {{
 *   callModel: import('./judge.js').CallModel,
 *   provider: string,
 *   apiKey: string | null,
 *   model: string,
 * }} `apiKey` is the key the pipeline checks before it calls the model; for a
 *   priority list it is the first provider's key. `model` is the effective
 *   single-provider model or the first model in a priority list.
 * @param {{ provider?: string, baseUrl?: string, env?: NodeJS.ProcessEnv, dailyBudget?: DailyBudget | null }} [options]
 */
export function resolveModelClient(options = {}) {
  const {
    provider = process.env.MODEL_PROVIDER || 'gemini',
    baseUrl = process.env.MODEL_BASE_URL || FIT_AI_BASE_URL,
    env = process.env,
    dailyBudget = null,
  } = options;
  const names = parseProviderList(provider);
  if (names.length === 0) names.push('gemini');

  if (names.length > 1) {
    return resolveList(names, baseUrl, env, dailyBudget);
  }

  const normalized = names[0] ?? 'gemini';
  if (normalized === 'gemini') {
    return {
      callModel: callGemini,
      provider: 'gemini',
      apiKey: null,
      model: env.MODEL_NAME || env.GEMINI_MODEL || LIST_PROVIDERS.gemini.defaultModel,
    };
  }

  if (OPENAI_COMPAT_PROVIDERS.has(normalized)) {
    const fit = createOpenAiCompatClient({ baseUrl });
    return {
      callModel: withProvider(dailyBudget ? withDailyBudget(fit, dailyBudget) : fit, 'fit-ai'),
      provider: normalized,
      apiKey: firstConfiguredKey(env.FIT_AI_API_KEY, env.MODEL_API_KEY),
      model: env.MODEL_NAME || env.FIT_AI_MODEL || LIST_PROVIDERS['fit-ai'].defaultModel,
    };
  }

  throw new Error(
    `resolveModelClient: unknown MODEL_PROVIDER "${provider}" ` +
      `(expected "gemini", "openai-compat", "fit-ai" or a list such as "gemini,fit-ai")`,
  );
}

/**
 * @param {string[]} names
 * @param {string} baseUrl
 * @param {NodeJS.ProcessEnv} env
 * @param {DailyBudget | null} dailyBudget
 */
function resolveList(names, baseUrl, env, dailyBudget) {
  /** @type {ProviderClient[]} */
  const clients = [];
  for (const raw of names) {
    const name = raw === 'openai-compat' ? 'fit-ai' : raw;
    const settings = LIST_PROVIDERS[name];
    if (settings === undefined) {
      throw new Error(`resolveModelClient: unknown provider "${raw}" in MODEL_PROVIDER list`);
    }
    if (clients.some((client) => client.name === name)) {
      throw new Error(`resolveModelClient: provider "${name}" is listed twice in MODEL_PROVIDER`);
    }
    const apiKey = firstConfiguredKey(env[settings.keyEnv]);
    if (apiKey === null) {
      throw new Error(
        `resolveModelClient: MODEL_PROVIDER lists "${name}" but ${settings.keyEnv} is not set`,
      );
    }
    clients.push({
      name,
      apiKey,
      model: env[settings.modelEnv] || settings.defaultModel,
      call:
        name === 'gemini'
          ? callGemini
          : dailyBudget
            ? withDailyBudget(createOpenAiCompatClient({ baseUrl }), dailyBudget)
            : createOpenAiCompatClient({ baseUrl }),
    });
  }

  return {
    callModel: createFallbackClient(clients),
    provider: clients.map((client) => client.name).join(','),
    apiKey: clients[0]?.apiKey ?? null,
    model: clients[0]?.model ?? LIST_PROVIDERS.gemini.defaultModel,
  };
}
