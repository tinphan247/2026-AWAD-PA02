/**
 * Semantic constraints for the checker command (PA#3, criterion 6).
 *
 * The checker runs the same `judgeConstraint` the worker uses, so the
 * committed dev run exercises the real prompt, schema check, timeout and
 * evidence mapping. It is a thin adapter: one call per (solution, semantic
 * constraint), and the call log entry is tagged with the dataset keys so the
 * run can be audited without the source code.
 */

import { callGemini } from '../model/gemini.js';
import { judgeConstraint } from '../model/judge.js';

/** @param {number} ms */
const realSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * HTTP statuses worth another try: rate limit and "model overloaded". A 400,
 * 403 or 404 (wrong key, wrong model name) would fail again, and a 500 is
 * left alone as before.
 */
const RETRYABLE_STATUS = new Set([429, 503]);

/**
 * @param {unknown} error the error the model client threw, if any
 * @param {string | null} reason the judge's unsure reason
 */
function isRetryable(error, reason) {
  if (reason === 'timeout') return true;
  if (reason !== 'model_error') return false;
  const status = /** @type {any} */ (error)?.status;
  return RETRYABLE_STATUS.has(status);
}

/**
 * @param {{
 *   apiKey: string,
 *   model: string,
 *   timeoutMs?: number,
 *   callLog?: { record: (entry: import('../model/calllog.js').CallLogEntry & {
 *     solution: string,
 *     constraint: string,
 *   }) => Promise<void> } | null,
 *   now?: () => Date,
 *   callModel?: import('../model/judge.js').CallModel,
 *   minIntervalMs?: number,
 *   maxRetries?: number,
 *   retryDelayMs?: number,
 *   budgetMs?: number,
 *   sleep?: (ms: number) => Promise<void>,
 *   clock?: () => number,
 *   onModelError?: ((info: {
 *     solution: string,
 *     constraint: string,
 *     attempt: number,
 *     status: number | null,
 *     message: string,
 *   }) => void) | null,
 * }} options
 *   `onModelError` is called for every failed model call, retries included.
 *   `budgetMs` is the wall-clock budget of the whole run, counted from this
 *   call. Once it is spent no new model call starts and every remaining pair is
 *   `unsure` with reason `deadline`, so a held-out run always finishes with
 *   one prediction per pair.
 * @returns {import('./dataset.js').SemanticCheck}
 */
export function createModelSemantic({
  apiKey,
  model,
  timeoutMs = 20_000,
  callLog = null,
  now,
  callModel = callGemini,
  minIntervalMs = 0,
  maxRetries = 0,
  retryDelayMs = 15_000,
  budgetMs = Number.POSITIVE_INFINITY,
  sleep = realSleep,
  clock = Date.now,
  onModelError = null,
}) {
  let nextId = 0;
  let nextSlot = Number.NEGATIVE_INFINITY;
  const stopAt = clock() + budgetMs;

  /**
   * Reserve the next start time, at least `minIntervalMs` after the previous
   * reservation (the free tier allows a few requests a minute). The slot is
   * taken synchronously, so pairs running in parallel each get their own slot
   * instead of all waiting the same time and firing together. Returns null
   * when the slot would start after the run budget.
   *
   * @returns {number | null}
   */
  const reserveSlot = () => {
    const start = Math.max(clock(), nextSlot);
    if (start >= stopAt) return null;
    nextSlot = start + minIntervalMs;
    return start;
  };

  /** @returns {{ verdict: 'unsure', evidence: [], unsureReason: string }} */
  const outOfTime = () => ({ verdict: 'unsure', evidence: [], unsureReason: 'deadline' });

  return async function semantic({ statement, constraint, source, solution }) {
    nextId += 1;
    const id = nextId;
    const record =
      callLog === null
        ? null
        : {
            record: (/** @type {import('../model/calllog.js').CallLogEntry} */ entry) =>
              callLog.record({ ...entry, solution, constraint: constraint.id }),
          };

    for (let attempt = 0; ; attempt += 1) {
      // Pacing and retry waits happen here, outside the judge, so they never
      // count against the call's own timeout. In the PA#3 dev run the 20 s
      // retry wait ran inside the 20 s deadline and every retry timed out.
      const start = reserveSlot();
      if (start === null) return outOfTime();
      const wait = start - clock();
      if (wait > 0) await sleep(wait);

      /** @type {unknown} */
      let lastError = null;
      const result = await judgeConstraint({
        submissionId: id,
        statement,
        constraint: { id, text: constraint.text },
        sourceCode: source,
        identities: [],
        apiKey,
        model,
        timeoutMs,
        callLog: record,
        // The dev set is a fixed batch, not a lab with a budget. The cap still
        // protects against a runaway if this adapter is reused elsewhere.
        costCapUsd: Number.POSITIVE_INFINITY,
        spentUsd: 0,
        now,
        callModel: async (input) => {
          try {
            return await callModel(input);
          } catch (error) {
            lastError = error;
            throw error;
          }
        },
      });

      // Diagnostics only: which HTTP status or error the model client threw.
      // The message comes from the API or the network layer, never from the
      // submitted code, and the pair is named by its dataset keys.
      if (onModelError !== null && lastError !== null) {
        const err = /** @type {any} */ (lastError);
        onModelError({
          solution,
          constraint: constraint.id,
          attempt,
          status: typeof err?.status === 'number' ? err.status : null,
          message: String(err?.message ?? err).slice(0, 200),
        });
      }

      const retry = attempt < maxRetries && isRetryable(lastError, result.unsureReason);
      if (!retry) {
        return {
          verdict: result.verdict,
          evidence: result.evidence,
          unsureReason: result.unsureReason,
        };
      }
      if (clock() + retryDelayMs >= stopAt) return outOfTime();
      await sleep(retryDelayMs);
    }
  };
}
