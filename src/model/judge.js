/**
 * One semantic-constraint judgement (PA#3, criterion 4).
 *
 * The pipeline is: anonymise the source, build a one-constraint prompt, call
 * the model with structured output, validate the schema, verify every
 * evidence line, then map the evidence back to the *original* line so
 * `eval.mjs` (`evidenceHits`) and the TA see the text the student submitted.
 *
 * Every failure becomes `unsure` with a reason from `UNSURE_REASONS`; nothing
 * here decides a deduction or changes a mark (FAQ-08, FAQ-09).
 */

import { makeCallLogEntry } from './calllog.js';
import { callGemini } from './gemini.js';
import { anonymizeCode, buildPrompt } from './prompt.js';
import { VERDICT_RESPONSE_SCHEMA, validateVerdictOutput } from './schema.js';

/** @typedef {{ line: number, text: string }} EvidenceLine */
/** @typedef {'pass' | 'violation' | 'unsure'} VerdictValue */

/**
 * @typedef {{
 *   verdict: VerdictValue,
 *   evidence: EvidenceLine[],
 *   decidedBy: 'model' | 'fallback',
 *   unsureReason: string | null,
 *   call: import('./calllog.js').CallLogEntry | null,
 * }} JudgeResult
 */

/**
 * @typedef {{
 *   text: string,
 *   requestId: string,
 *   tokensIn: number,
 *   tokensOut: number,
 *   latencyMs: number,
 *   model?: string,
 *   provider?: string,
 * }} ModelReply
 */

/**
 * @typedef {(input: {
 *   apiKey: string,
 *   model: string,
 *   system: string,
 *   user: string,
 *   responseSchema?: unknown,
 *   timeoutMs: number,
 *   signal?: AbortSignal,
 *   deadlineMs?: number,
 *   onProviderStart?: (info: { provider: string, model: string }) => void,
 *   onBudgetCheckStart?: () => void,
 *   onExternalStart?: () => void,
 *   onAttempt?: (attempt: {
 *     provider: string,
 *     model: string,
 *     outcome: 'timeout' | 'error' | 'skipped',
 *     errorCode: string,
 *     latencyMs: number,
 *   }) => Promise<void> | void,
 * }) => Promise<ModelReply>} CallModel
 */

/**
 * Collapse whitespace for comparison only. The evidence text written to the
 * database and the predictions file is always the original line, trimmed.
 *
 * @param {string} line
 * @returns {string}
 */
export function normalizeLine(line) {
  return line.trim().replace(/\s+/g, ' ');
}

/**
 * Schema guardrail: the reply must be exactly one bare JSON document. A
 * markdown fence, prose before or after the JSON, or several documents make
 * `JSON.parse` throw, and the caller turns that into `unsure`
 * (`schema_invalid`). Only surrounding whitespace is tolerated.
 *
 * @param {string} text
 * @returns {unknown}
 */
export function parseModelJson(text) {
  return JSON.parse(text.trim());
}

/**
 * Check the model's evidence against the anonymised code it actually saw (a line
 * that is blank after anonymising, such as a comment-only line, never counts), then
 * return the original line text. Returns null when any line is out of range or
 * does not match, which the caller turns into `unsure`.
 *
 * @param {{
 *   evidence: EvidenceLine[],
 *   anonymizedLines: string[],
 *   originalLines: string[],
 * }} input
 * @returns {EvidenceLine[] | null}
 */
export function verifyEvidence({ evidence, anonymizedLines, originalLines }) {
  /** @type {EvidenceLine[]} */
  const mapped = [];

  for (const entry of evidence) {
    if (!Number.isInteger(entry.line) || entry.line < 1 || entry.line > originalLines.length) {
      return null;
    }

    const original = originalLines[entry.line - 1] ?? '';
    const anonymized = anonymizedLines[entry.line - 1] ?? '';
    const candidate = normalizeLine(entry.text);

    // Comments are blanked before the model sees the code, so a line that is
    // empty after anonymising held only a comment (or nothing). Citing it
    // means the model did not read it from what it was shown.
    if (normalizeLine(anonymized).length === 0) return null;
    if (candidate.length === 0) return null;
    if (candidate !== normalizeLine(anonymized) && candidate !== normalizeLine(original)) {
      return null;
    }

    const text = original.trim();
    if (text.length === 0) return null;
    mapped.push({ line: entry.line, text });
  }

  return mapped;
}

/**
 * Timeout guardrail. Race a model call against a deadline that this module
 * owns, so a client that ignores `timeoutMs` (or never answers) cannot stall
 * the worker. The call is wrapped in `.then` so a synchronous throw is also
 * caught, and the original promise gets a no-op handler so that a failure
 * arriving after the deadline is not an unhandled rejection. A reply that
 * arrives after the deadline is discarded.
 *
 * @template T
 * @param {() => Promise<T>} start
 * @param {number} ms
 * @returns {Promise<T>}
 */
/**
 * @template T
 * @param {(ctx: { signal: AbortSignal, deadlineMs: number }) => Promise<T>} start
 * @param {number} ms
 * @returns {Promise<T>}
 */
function withDeadline(start, ms) {
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const controller = new AbortController();
  const deadlineMs = Date.now() + ms;
  const call = Promise.resolve().then(() => start({ signal: controller.signal, deadlineMs }));
  call.catch(() => {});
  const deadline = /** @type {Promise<never>} */ (
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = /** @type {any} */ (new Error('model call exceeded its deadline'));
        error.code = 'TIMEOUT';
        controller.abort(error);
        reject(error);
      }, ms);
    })
  );
  return Promise.race([call, deadline]).finally(() => clearTimeout(timer));
}

/**
 * Judge one (submission, constraint) pair.
 *
 * `callModel` is injectable so tests never touch the network. `spentUsd` is
 * the lab's cost so far; when it has reached `costCapUsd` the call is skipped
 * and the pair becomes `unsure` with `cost_cap`.
 *
 * @param {{
 *   submissionId: number,
 *   statement: string,
 *   constraint: { id: number, text: string },
 *   sourceCode: string,
 *   identities?: string[],
 *   apiKey: string,
 *   model: string,
 *   timeoutMs?: number,
 *   callLog?: {
 *     record: (entry: import('./calllog.js').CallLogEntry) => Promise<void>,
 *     recordFailure?: (failure: {
 *       submissionId: number,
 *       constraintId: number,
 *       provider: string,
 *       model: string,
 *       latencyMs: number,
 *       outcome: 'timeout' | 'error',
 *       errorCode: string,
 *     }) => Promise<void>,
 *   } | null,
 *   onProviderAttempt?: ((attempt: {
 *     provider: string,
 *     model: string,
 *     outcome: 'timeout' | 'error' | 'skipped',
 *     errorCode: string,
 *     latencyMs: number,
 *   }) => Promise<void> | void) | null,
 *   costCapUsd?: number,
 *   spentUsd?: number,
 *   now?: () => Date,
 *   callModel?: CallModel,
 * }} input
 * @returns {Promise<JudgeResult>}
 */
export async function judgeConstraint({
  submissionId,
  statement,
  constraint,
  sourceCode,
  identities = [],
  apiKey,
  model,
  timeoutMs = 20_000,
  callLog = null,
  onProviderAttempt = null,
  costCapUsd = Number.POSITIVE_INFINITY,
  spentUsd = 0,
  now = () => new Date(),
  callModel = callGemini,
}) {
  /** @param {string} reason @param {import('./calllog.js').CallLogEntry | null} [call] @returns {JudgeResult} */
  const unsure = (reason, call = null) => ({
    verdict: 'unsure',
    evidence: [],
    decidedBy: 'fallback',
    unsureReason: reason,
    call,
  });

  // Fail closed: only a spend strictly below the cap may reach the model, so a
  // cap or a spend that is NaN (every comparison false) can never let a call through.
  if (!(spentUsd < costCapUsd)) return unsure('cost_cap');

  const anonymized = anonymizeCode(sourceCode, { identities });
  const { system, user } = buildPrompt({ statement, constraint, code: anonymized });

  let reply;
  const startedMs = now().getTime();
  /** @type {string | null} */
  let activeProvider = callModel === callGemini ? 'gemini' : null;
  /** @type {string | null} */
  let activeModel = callModel === callGemini ? model : null;
  /** @type {'pending_external' | 'budget' | 'external' | 'attempt_logged'} */
  let requestState = 'pending_external';
  try {
    reply = await withDeadline(
      ({ signal, deadlineMs }) =>
        callModel({
          apiKey,
          model,
          system,
          user,
          responseSchema: VERDICT_RESPONSE_SCHEMA,
          timeoutMs,
          signal,
          deadlineMs,
          onProviderStart: (/** @type {{ provider: string, model: string }} */ info) => {
            activeProvider = info.provider;
            activeModel = info.model;
            requestState = 'external';
          },
          onBudgetCheckStart: () => {
            requestState = 'budget';
          },
          onExternalStart: () => {
            requestState = 'external';
          },
          onAttempt: async (attempt) => {
            requestState = 'attempt_logged';
            if (
              attempt.errorCode !== 'BUDGET' &&
              callLog !== null &&
              typeof callLog.recordFailure === 'function'
            ) {
              try {
                await callLog.recordFailure({
                  submissionId,
                  constraintId: constraint.id,
                  provider: attempt.provider,
                  model: attempt.model,
                  latencyMs: attempt.latencyMs,
                  outcome: attempt.outcome === 'timeout' ? 'timeout' : 'error',
                  errorCode: attempt.errorCode,
                });
              } catch {
                // Best-effort failure logging.
              }
            }
            if (onProviderAttempt !== null) {
              await onProviderAttempt(attempt);
            }
          },
        }),
      timeoutMs,
    );
  } catch (error) {
    const code = /** @type {any} */ (error)?.code;
    const status = /** @type {any} */ (error)?.status;
    const outcome = code === 'TIMEOUT' ? 'timeout' : 'error';
    const state = /** @type {'pending_external' | 'budget' | 'external' | 'attempt_logged'} */ (
      requestState
    );
    const skipFailureRecord =
      code === 'BUDGET' || state === 'budget' || (code === 'TIMEOUT' && state === 'attempt_logged');
    if (!skipFailureRecord && callLog !== null && typeof callLog.recordFailure === 'function') {
      try {
        await callLog.recordFailure({
          submissionId,
          constraintId: constraint.id,
          provider: String(/** @type {any} */ (error)?.provider ?? activeProvider ?? 'unknown'),
          model: String(/** @type {any} */ (error)?.model ?? activeModel ?? model),
          latencyMs: Math.max(0, now().getTime() - startedMs),
          outcome,
          errorCode: String(code ?? (status ? `HTTP_${status}` : 'model_error')),
        });
      } catch {
        // Best-effort failure logging; never block returning unsure.
      }
    }
    return unsure(code === 'TIMEOUT' ? 'timeout' : 'model_error');
  }

  // A priority list of providers (see provider.js) can answer with a different
  // model than the one passed in; log and bill the one that actually answered.
  const call = makeCallLogEntry({
    submissionId,
    constraintId: constraint.id,
    provider: reply.provider ?? 'google',
    model: reply.model ?? model,
    result: reply,
    prompt: user,
    at: now(),
  });
  if (callLog !== null) {
    try {
      await callLog.record(call);
    } catch {
      // The model already answered and was billed; a recorder failure must not
      // make the job retry and bill the model again. The call is still returned.
    }
  }

  let parsed;
  try {
    parsed = parseModelJson(reply.text);
  } catch {
    return unsure('schema_invalid', call);
  }

  const validated = validateVerdictOutput(parsed);
  if (!validated.ok) return unsure('schema_invalid', call);

  if (validated.verdict === 'unsure') {
    return {
      verdict: 'unsure',
      evidence: [],
      decidedBy: 'model',
      unsureReason: 'model_unsure',
      call,
    };
  }

  if (validated.verdict === 'pass') {
    return { verdict: 'pass', evidence: [], decidedBy: 'model', unsureReason: null, call };
  }

  const mapped = verifyEvidence({
    evidence: validated.evidence,
    anonymizedLines: anonymized.split('\n'),
    originalLines: sourceCode.split('\n'),
  });

  if (mapped === null || mapped.length === 0) return unsure('evidence_mismatch', call);

  return { verdict: 'violation', evidence: mapped, decidedBy: 'model', unsureReason: null, call };
}
