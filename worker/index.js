import { createHardRules } from '../src/checker/hard-rules/index.js';
import { createJudge } from '../src/judge/pipeline.js';
import { createCallRecorder } from '../src/judge/recorder.js';
import { createLogger, createPostgresOpsLogStore } from '../src/obs/logger.js';
import { evaluateJudgeSlo } from '../src/obs/slo.js';
import { createPostgresTraceStore, createTraceRecorder } from '../src/obs/trace.js';
import { resolveBuildSha, upsertHeartbeat } from '../src/obs/version.js';
import { resolveModelClient } from '../src/model/provider.js';
import { parseDailyCapUsd, spentTodayUsd } from '../src/model/budget.js';
import { runWorker } from '../src/queue/worker.js';
import { createPostgresDb } from '../src/repo/postgres.js';

// The worker runs on its own machine (the worker VM), apart from the web app.
// It holds the model key; the sandbox it starts never receives it.
const databaseUrl = process.env.DATABASE_URL ?? '';
if (databaseUrl === '') {
  console.error('worker: DATABASE_URL is not set');
  process.exit(1);
}

// FIT-AI student keys have a 2 USD per-key daily budget. The 1.8 USD default
// leaves headroom; the application check remains best effort under concurrency.
const rawDailyCapUsd = process.env.FIT_AI_DAILY_CAP_USD;
let dailyCapUsd;
try {
  dailyCapUsd = parseDailyCapUsd(rawDailyCapUsd);
} catch (error) {
  console.error(`worker: ${/** @type {Error} */ (error).message}`);
  process.exit(1);
}
// MODEL_PROVIDER picks the client (default "gemini"; "fit-ai" / "openai-compat"
// calls an OpenAI-compatible gateway such as HCMUS's FIT-AI service instead).
// An unknown value is a startup error, not a silent fallback to Gemini.
const db = createPostgresDb(databaseUrl);
let callModel;
let provider;
let apiKey;
let model;
try {
  ({ callModel, provider, apiKey, model } = resolveModelClient({
    dailyBudget: {
      capUsd: dailyCapUsd,
      spentToday: (model) => spentTodayUsd(db, model, new Date()),
    },
  }));
} catch (error) {
  console.error(`worker: ${/** @type {Error} */ (error).message}`);
  process.exit(1);
}
// Gemini keeps the legacy MODEL_API_KEY / GEMINI_API_KEY fallback. FIT-AI
// resolves FIT_AI_API_KEY first and must never receive a Gemini key by fallback.
apiKey ??=
  provider === 'gemini'
    ? process.env.MODEL_API_KEY || process.env.GEMINI_API_KEY || ''
    : process.env.MODEL_API_KEY || '';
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
  model,
  timeoutMs: Number(process.env.MODEL_TIMEOUT_MS ?? 20_000),
  recorder: createCallRecorder({ db, filePath: process.env.MODEL_CALL_LOG || null }),
  callModel,
});

const workerId = process.env.WORKER_ID ?? 'worker-1';
const concurrency = Number(process.env.WORKER_CONCURRENCY ?? 1);
const buildSha = resolveBuildSha();
const startedAt = new Date();
const logger = createLogger({
  service: 'worker',
  buildSha,
  store: createPostgresOpsLogStore(db),
});
const tracer = createTraceRecorder({
  service: 'worker',
  store: createPostgresTraceStore(db),
});
logger.info('worker.started', { workerId, provider, model, concurrency, buildSha });
await upsertHeartbeat(db, {
  instanceId: workerId,
  service: 'worker',
  buildSha,
  startedAt,
  seenAt: startedAt,
  meta: { concurrency, provider, model },
}).catch(() => {});

// Evaluate SLO periodically while jobs were recently active (16m window), so
// stalled submissions still fire alerts even if no new job finishes, while
// allowing Neon to scale to zero when truly idle (0 before first job).
let lastActivityAtMs = 0;
const sloTimer = setInterval(() => {
  if (lastActivityAtMs > 0 && Date.now() - lastActivityAtMs <= 16 * 60_000) {
    void evaluateJudgeSlo(db, { logger }).catch(() => {});
  }
}, 30_000);
sloTimer.unref();

runWorker({
  db,
  judge,
  workerId,
  concurrency,
  logger,
  tracer,
  pollIntervalMs: Number(process.env.POLL_INTERVAL_MS ?? 1000),
  maxIdleDelayMs: Number(process.env.WORKER_MAX_IDLE_MS ?? 30_000),
  signal: controller.signal,
  onJobProcessed: async () => {
    lastActivityAtMs = Date.now();
    await upsertHeartbeat(db, {
      instanceId: workerId,
      service: 'worker',
      buildSha,
      startedAt,
      seenAt: new Date(),
      meta: { concurrency, provider, model },
    });
    await evaluateJudgeSlo(db, { logger });
  },
})
  .finally(() => clearInterval(sloTimer))
  .then(() => logger.flush())
  .then(() => db.close())
  .catch((error) => {
    console.error('worker failed:', error?.message ?? error);
    process.exit(1);
  });
