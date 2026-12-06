import { createHardRules } from '../src/checker/hard-rules/index.js';
import { createJudge } from '../src/judge/pipeline.js';
import { createCallRecorder } from '../src/judge/recorder.js';
import { resolveModelClient } from '../src/model/provider.js';
import { spentTodayUsd } from '../src/model/budget.js';
import { runWorker } from '../src/queue/worker.js';
import { createPostgresDb } from '../src/repo/postgres.js';

// The worker runs on its own machine (the worker VM), apart from the web app.
// It holds the model key; the sandbox it starts never receives it.
const databaseUrl = process.env.DATABASE_URL ?? '';
if (databaseUrl === '') {
  console.error('worker: DATABASE_URL is not set');
  process.exit(1);
}

// MODEL_PROVIDER picks the client (default "gemini"; "fit-ai" / "openai-compat"
// calls an OpenAI-compatible gateway such as HCMUS's FIT-AI service instead).
// An unknown value is a startup error, not a silent fallback to Gemini.
const db = createPostgresDb(databaseUrl);
// FIT-AI spending is capped per day (FIT_AI_DAILY_CAP_USD, default 1.8 USD, below
// the 2 USD per-key budget of the gateway). Gemini is not capped here.
const dailyCapUsd = Number(process.env.FIT_AI_DAILY_CAP_USD ?? 1.8);
let callModel;
let provider;
let apiKey;
try {
  ({ callModel, provider, apiKey } = resolveModelClient({
    dailyBudget: {
      capUsd: dailyCapUsd,
      spentToday: (model) => spentTodayUsd(db, model, new Date()),
    },
  }));
} catch (error) {
  console.error(`worker: ${/** @type {Error} */ (error).message}`);
  process.exit(1);
}
// Single-provider mode uses MODEL_API_KEY (or GEMINI_API_KEY); a priority list
// reads one key per provider inside resolveModelClient.
apiKey ??= process.env.MODEL_API_KEY ?? process.env.GEMINI_API_KEY ?? '';
if (apiKey === '') {
  console.warn('worker: no model key; semantic constraints will be unsure');
}

const controller = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => controller.abort());
}

const judge = createJudge({
  db,
  rules: await createHardRules(),
  apiKey,
  model: process.env.MODEL_NAME || (provider === 'gemini' ? 'gemini-3.1-flash-lite' : 'Qwen-27B'),
  timeoutMs: Number(process.env.MODEL_TIMEOUT_MS ?? 20_000),
  recorder: createCallRecorder({ db, filePath: process.env.MODEL_CALL_LOG || null }),
  callModel,
});

runWorker({
  db,
  judge,
  workerId: process.env.WORKER_ID ?? 'worker-1',
  pollIntervalMs: Number(process.env.POLL_INTERVAL_MS ?? 1000),
  maxIdleDelayMs: Number(process.env.WORKER_MAX_IDLE_MS ?? 30_000),
  signal: controller.signal,
})
  .then(() => db.close())
  .catch((error) => {
    console.error('worker failed:', error?.message ?? error);
    process.exit(1);
  });
