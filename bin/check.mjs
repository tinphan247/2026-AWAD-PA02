#!/usr/bin/env node
/**
 * LeeTKOB checker (PA#3, criterion 6).
 *
 * One command, takes a dataset folder, writes a prediction JSONL file:
 *
 *   node bin/check.mjs --dataset leetkob-eval --out runs/pa3-dev/predictions.jsonl
 *
 * Next to it, `decisions.jsonl` records who decided each pair (`hard_rule`,
 * `model`, `model_off`) and whether the model was called, so a run shows that
 * no ban-list pair reached the model. predictions.jsonl keeps exactly the
 * fields eval.mjs reads.
 *
 * With MODEL_OFF=1, or with no GEMINI_API_KEY / MODEL_API_KEY, it runs the
 * hard rules only and writes `unsure` for every semantic constraint, opening
 * no network connection. With a key it calls the same `judgeConstraint` the
 * worker uses and writes `calls.jsonl` next to the predictions; the prompt in
 * that log is the anonymised one (PA#3 exception in AGENTS.md). Student source
 * code is never printed.
 *
 * Core variables read on purpose: the key, MODEL_NAME, MODEL_OFF and
 * MODEL_PROVIDER (default "gemini"; "fit-ai" / "openai-compat" calls an
 * OpenAI-compatible gateway instead, e.g. HCMUS's FIT-AI service — see
 * `src/model/provider.js`). Timeout, pacing, parallelism and the run budget
 * are defaults below, so the CI job, Dockerfile.checker with marking.env, and
 * a laptop run the same checker. The MODEL_* tuning variables still override
 * them for a one-off run.
 *
 * The held-out run has 30 minutes. After CHECK_BUDGET_MS (25 min) no new model
 * call starts and every remaining semantic pair is written as `unsure`
 * (reason `deadline` in decisions.jsonl), so the output always has one line
 * per pair and the run ends in time.
 */

import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

import { DatasetError, checkDataset } from '../src/checker/dataset.js';
import { createModelSemantic } from '../src/checker/model-semantic.js';
import { createCallLog } from '../src/model/calllog.js';
import { resolveModelClient } from '../src/model/provider.js';

const USAGE = 'usage: node bin/check.mjs --dataset <folder> --out <predictions.jsonl>';

/** @param {string} name */
function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const datasetArg = arg('--dataset');
const outArg = arg('--out');
if (!datasetArg || !outArg) {
  console.error(`missing --dataset or --out\n${USAGE}`);
  process.exit(2);
}

const dataset = resolve(datasetArg);
const out = resolve(outArg);
// MODEL_PROVIDER picks the client (default "gemini"; "fit-ai" / "openai-compat"
// calls an OpenAI-compatible gateway instead, e.g. HCMUS's FIT-AI service; a
// list such as "gemini,fit-ai" tries them in order). Resolved even when the
// model is off, so a typo in MODEL_PROVIDER still fails fast instead of
// silently running with the model off.
let callModel;
let provider;
let resolvedKey;
try {
  ({ callModel, provider, apiKey: resolvedKey } = resolveModelClient());
} catch (error) {
  console.error(/** @type {Error} */ (error).message);
  process.exit(2);
}
// Single-provider mode reads GEMINI_API_KEY or MODEL_API_KEY; a priority list
// reads one key per provider inside resolveModelClient.
const apiKey = resolvedKey ?? process.env.GEMINI_API_KEY ?? process.env.MODEL_API_KEY ?? '';
const modelWanted = process.env.MODEL_OFF !== '1' && apiKey !== '';
const model =
  process.env.MODEL_NAME || (provider === 'gemini' ? 'gemini-3.1-flash-lite' : 'Qwen-27B');

/**
 * A positive number from the environment, or the default.
 * @param {string} name
 * @param {number} fallback
 */
function envNumber(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

// The lite model answers in about 17 s (PA#3 demo), so 30 s per call.
const TIMEOUT_MS = envNumber('MODEL_TIMEOUT_MS', 30_000);
// Space call starts by 4 s (15 a minute, the free-tier rate), retry a 429,
// 503 or timeout up to 6 times after 20 s (a 429 here is the per-minute quota,
// so the retries together span about two minutes).
const MIN_INTERVAL_MS = envNumber('MODEL_MIN_INTERVAL_MS', 4_000);
const MAX_RETRIES = envNumber('MODEL_MAX_RETRIES', 6);
const RETRY_DELAY_MS = envNumber('MODEL_RETRY_DELAY_MS', 20_000);
// With a call every 4 s and 17 s per call, about 5 calls are in flight.
const CONCURRENCY = envNumber('MODEL_CONCURRENCY', 6);
// 25 min of model calls leaves room for start-up and the last calls in flight
// (each ends within TIMEOUT_MS) inside the 30 min held-out limit.
const BUDGET_MS = envNumber('CHECK_BUDGET_MS', 25 * 60_000);

const startedAt = Date.now();
mkdirSync(dirname(out), { recursive: true });

/** @type {import('../src/checker/dataset.js').SemanticCheck | null} */
let semantic = null;
if (modelWanted) {
  // A fresh log per run, next to the predictions. The prompt it stores is the
  // anonymised one the model saw (PA#3 exception in AGENTS.md), never the
  // submitted source.
  const callsPath = join(dirname(out), 'calls.jsonl');
  writeFileSync(callsPath, '', 'utf8');
  semantic = createModelSemantic({
    apiKey,
    model,
    timeoutMs: TIMEOUT_MS,
    minIntervalMs: MIN_INTERVAL_MS,
    maxRetries: MAX_RETRIES,
    retryDelayMs: RETRY_DELAY_MS,
    budgetMs: BUDGET_MS,
    callModel,
    onModelError: (info) =>
      console.error(
        `model error ${info.solution} ${info.constraint} attempt ${info.attempt}: ` +
          `status ${info.status ?? 'none'}: ${info.message}`,
      ),
    callLog: createCallLog({ filePath: callsPath }),
  });
}

let result;
try {
  result = await checkDataset({ dataset, semantic, concurrency: CONCURRENCY });
} catch (error) {
  if (!(error instanceof DatasetError)) throw error;
  console.error(`${error.message}\n${USAGE}`);
  process.exit(1);
}

/**
 * Write through a temporary file so a failed run never leaves half a file.
 * @param {string} file
 * @param {unknown[]} rows
 */
function writeJsonl(file, rows) {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, rows.map((r) => JSON.stringify(r) + '\n').join(''), 'utf8');
  renameSync(tmp, file);
}

writeJsonl(out, result.predictions);
writeJsonl(join(dirname(out), 'decisions.jsonl'), result.decisions);

/** @type {Record<string, number>} */
const counts = { pass: 0, violation: 0, unsure: 0 };
for (const p of result.predictions) counts[p.verdict] = (counts[p.verdict] ?? 0) + 1;
/** @type {Record<string, number>} */
const reasons = {};
for (const d of result.decisions) {
  if (d.unsure_reason !== null) reasons[d.unsure_reason] = (reasons[d.unsure_reason] ?? 0) + 1;
}
const reasonText = Object.entries(reasons)
  .map(([reason, n]) => `${reason} ${n}`)
  .join(', ');
console.log(
  `wrote ${result.predictions.length} predictions to ${out} ` +
    `(pass ${counts.pass}, violation ${counts.violation}, unsure ${counts.unsure}; ` +
    `model ${modelWanted ? `on (${model})` : 'off'}; ` +
    `${Math.round((Date.now() - startedAt) / 1000)} s)` +
    (reasonText
      ? `
unsure by reason: ${reasonText}`
      : ''),
);
