/**
 * The judge a worker runs for one submission (PA#3, criteria 2, 3 and 4).
 *
 * The queue hands over `{ id, labId, sourceCode, constraints }`; the lab row
 * supplies the statement, the tests and the cost cap. The order is the one
 * `src/queue/worker.js` documents:
 *
 *   1. sandbox  — compile and run every test, never on the host;
 *   2. hard rules — a ban list is decided by tree-sitter and never reaches
 *      the model (criterion 3);
 *   3. model    — every semantic constraint, one call per pair, with the code
 *      anonymised and the evidence checked against the original lines
 *      (criterion 4).
 *
 * Nothing here changes a mark: a pair the model cannot decide is `unsure` with
 * a reason, and a TA decides (FAQ-08, FAQ-09).
 */

import { parseBanList } from '../checker/hard-rules/ban-list.js';
import { callGemini } from '../model/gemini.js';
import { judgeConstraint } from '../model/judge.js';
import { currentLogContext } from '../obs/logger.js';
import { runInSandbox } from '../sandbox/run.js';

/** @type {Map<number, Promise<void>>} */
const labBudgetLocks = new Map();

/**
 * Serialize cost-cap check + model call + call recording per labId so
 * concurrent worker lanes cannot both read a stale `spentUsd` and overspend.
 *
 * @template T
 * @param {number} labId
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
async function withLabBudgetLock(labId, fn) {
  const previous = labBudgetLocks.get(labId) ?? Promise.resolve();
  /** @type {() => void} */
  let release = () => {};
  const current = new Promise((resolve) => {
    release = () => resolve(undefined);
  });
  const tail = previous.then(() => current);
  labBudgetLocks.set(labId, tail);
  await previous;
  try {
    return await fn();
  } finally {
    release();
    if (labBudgetLocks.get(labId) === tail) {
      labBudgetLocks.delete(labId);
    }
  }
}

/**
 * @typedef {import('../queue/worker.js').SubmissionToJudge} SubmissionToJudge
 * @typedef {import('../queue/claim.js').JudgeResult} JudgeResult
 * @typedef {import('../queue/claim.js').VerdictRow} VerdictRow
 */

/**
 * One constraint's outcome, whatever decided it. Both `HardRuleResult` and the
 * model's `JudgeResult` fit this shape.
 *
 * @typedef {{
 *   verdict: 'pass' | 'violation' | 'unsure',
 *   evidence: Array<{ line: number, text: string }>,
 *   decidedBy: 'hard_rule' | 'model' | 'fallback',
 *   unsureReason: string | null,
 * }} ConstraintVerdict
 */

/**
 * The values `verdicts.unsure_reason` accepts (`db/migrations/001_init.sql`,
 * widened by `002_compile_error_reason.sql`).
 * A reason outside this set would abort the transaction that stores the job,
 * so an unexpected one is stored as `model_unsure` instead of losing the whole
 * submission and re-billing the model on the retry.
 *
 * @type {ReadonlySet<string>}
 */
const STORABLE_UNSURE_REASONS = new Set([
  'model_unsure',
  'schema_invalid',
  'evidence_mismatch',
  'timeout',
  'cost_cap',
  'hard_rule_unsure',
  'compile_error',
]);

/**
 * Turn a decision into the row `completeJob()` inserts.
 *
 * @param {number} constraintId
 * @param {ConstraintVerdict} result
 * @returns {VerdictRow}
 */
function toRow(constraintId, result) {
  const reason = result.unsureReason;
  return {
    constraintId,
    verdict: result.verdict,
    evidence: result.evidence,
    decidedBy: result.decidedBy,
    unsureReason: reason === null || STORABLE_UNSURE_REASONS.has(reason) ? reason : 'model_unsure',
  };
}

/**
 * The statement, tests and cost cap the judge needs; the queue's
 * `loadSubmission()` deliberately returns none of them.
 *
 * @param {import('../repo/db.js').Db} db
 * @param {number} labId
 * @returns {Promise<{
 *   statement: string,
 *   tests: Array<{ name: string, input: string, output: string }>,
 *   costCapUsd: number,
 * }>}
 */
async function loadLab(db, labId) {
  const { rows } = await db.query(
    'SELECT statement, tests_json, cost_cap_usd FROM labs WHERE id = $1',
    [labId],
  );
  const row = rows[0];
  if (!row) throw new Error(`lab ${labId} not found`);
  return {
    statement: String(row.statement),
    tests: /** @type {Array<{ name: string, input: string, output: string }>} */ (
      row.tests_json ?? []
    ),
    // numeric arrives as a string from pg.
    costCapUsd: Number(row.cost_cap_usd),
  };
}

/**
 * What the lab has spent on model calls so far, across all its submissions.
 *
 * @param {import('../repo/db.js').Db} db
 * @param {number} labId
 * @returns {Promise<number>}
 */
async function labSpentUsd(db, labId) {
  const { rows } = await db.query(
    `SELECT COALESCE(SUM(calls.cost_usd), 0)::float8 AS spent
       FROM model_calls calls
       JOIN submissions submissions ON submissions.id = calls.submission_id
      WHERE submissions.lab_id = $1`,
    [labId],
  );
  return Number(rows[0]?.spent ?? 0);
}

/**
 * Build the `judge` the worker loop calls. Every collaborator is injectable so
 * `npm test` runs without Docker, a network or a real model.
 *
 * With no `apiKey` the hard rules still decide ban lists and every semantic
 * pair is `unsure` without a network attempt — the same contract as the
 * checker's `MODEL_OFF=1`.
 *
 * @param {{
 *   db: import('../repo/db.js').Db,
 *   rules: import('../checker/hard-rules/index.js').HardRules,
 *   apiKey?: string,
 *   model: string,
 *   timeoutMs?: number,
 *   sandbox?: typeof runInSandbox,
 *   acceptedOnly?: boolean,
 *   modelJudge?: typeof judgeConstraint,
 *   callModel?: import('../model/judge.js').CallModel,
 *   recorder?: {
 *     record: (entry: import('../model/calllog.js').CallLogEntry) => Promise<void>,
 *     recordFailure?: (failure: any) => Promise<void>,
 *   } | null,
 *   now?: () => Date,
 *   identities?: string[] | ((submission: SubmissionToJudge) => string[]) | undefined,
 * }} options
 * @returns {(submission: SubmissionToJudge, trace?: { tracer?: ReturnType<typeof import('../obs/trace.js').createTraceRecorder> | null, parentSpanId?: string | null }) => Promise<JudgeResult>}
 */
export function createJudge({
  db,
  rules,
  apiKey = '',
  model,
  timeoutMs = 20_000,
  sandbox = runInSandbox,
  acceptedOnly = false,
  modelJudge = judgeConstraint,
  callModel = callGemini,
  recorder = null,
  now = () => new Date(),
  identities = undefined,
}) {
  const ask = apiKey.length > 0 ? modelJudge : null;

  /** @type {import('../model/judge.js').JudgeResult} */
  const modelOff = {
    verdict: 'unsure',
    evidence: [],
    decidedBy: 'fallback',
    unsureReason: 'model_unsure',
    call: null,
  };

  return async function judge(submission, trace = {}) {
    const tracer = trace.tracer ?? null;
    const parentSpanId = trace.parentSpanId ?? null;
    const logCtx = currentLogContext();
    const traceId = submission.traceId ?? logCtx.traceId ?? `sub-${submission.id}`;
    const jobId = logCtx.jobId ?? null;
    const attempt = logCtx.attempt ?? 1;

    const lab = await loadLab(db, submission.labId);
    const run =
      tracer === null
        ? await sandbox({ sourceCode: submission.sourceCode, tests: lab.tests })
        : await tracer.withSpan(
            {
              traceId,
              parentSpanId,
              submissionId: submission.id,
              jobId,
              attempt,
              stage: 'sandbox.run',
            },
            async (spanCtx) => {
              const out = await sandbox({ sourceCode: submission.sourceCode, tests: lab.tests });
              spanCtx.setAttributes({
                verdict: out.verdict,
                testCount: out.tests.length,
                passedCount: out.tests.filter((t) => t.verdict === 'AC').length,
              });
              return out;
            },
          );
    // FAQ-04: https://github.com/tkob-team/LeeTKOB-FAQ/blob/main/FAQ.md#faq-04
    // The PA5 worker only reviews accepted solutions. Earlier checker clients
    // still use the full diagnostic output even when compilation fails.
    if (acceptedOnly && run.verdict !== 'AC') {
      return { judgeVerdict: run.verdict, testResults: run.tests, verdicts: [] };
    }
    let spentUsd = await labSpentUsd(db, submission.labId);

    // Collect every identity the caller knows about for this submission, so
    // anonymizeCode can redact a name or MSSV that survives in a string literal
    // (comments are already blanked, e-mail addresses always are). The list is
    // best-effort: nothing here must stop a submission from being judged.
    /** @type {string[]} */
    const collected = [];
    if (typeof identities === 'function') {
      try {
        const fromFn = identities(submission);
        if (Array.isArray(fromFn)) collected.push(...fromFn);
      } catch {
        // ignore
      }
    } else if (Array.isArray(identities)) {
      collected.push(...identities);
    }
    if (Array.isArray(submission.identities)) collected.push(...submission.identities);
    if (typeof submission.studentName === 'string' && submission.studentName.trim() !== '') {
      collected.push(submission.studentName);
    }
    if (submission.studentId !== undefined && submission.studentId !== null) {
      collected.push(String(submission.studentId));
    }
    try {
      const { rows } = await db.query(
        `SELECT u.email FROM users u JOIN submissions s ON s.student_id = u.id WHERE s.id = $1`,
        [submission.id],
      );
      if (rows[0]?.email) {
        collected.push(String(rows[0].email));
        const local = String(rows[0].email).split('@')[0];
        if (local) collected.push(local);
      }
    } catch {
      // ignore: identity lookup is best-effort
    }

    /** @type {VerdictRow[]} */
    const verdicts = [];
    for (const constraint of submission.constraints) {
      const banList = parseBanList(constraint.text);
      if (banList !== null) {
        const hardOut =
          tracer === null
            ? rules.check(submission.sourceCode, banList)
            : await tracer.withSpan(
                {
                  traceId,
                  parentSpanId,
                  submissionId: submission.id,
                  jobId,
                  attempt,
                  stage: 'hard_rules.check',
                  attributes: { constraintId: constraint.id },
                },
                async (spanCtx) => {
                  const res = rules.check(submission.sourceCode, banList);
                  spanCtx.setAttributes({ verdict: res.verdict });
                  return res;
                },
              );
        verdicts.push(toRow(constraint.id, hardOut));
        continue;
      }

      // Code that does not compile is not worth a model call (cost): a TA
      // settles the semantic pair. The ban list above still ran.
      if (run.verdict === 'CE') {
        if (tracer !== null) {
          const tNow = now();
          await tracer.recordSpan({
            traceId,
            parentSpanId,
            submissionId: submission.id,
            jobId,
            attempt,
            stage: 'model.call',
            startedAt: tNow,
            endedAt: tNow,
            status: 'skipped',
            attributes: { constraintId: constraint.id, skipReason: 'compile_error' },
          });
        }
        verdicts.push(
          toRow(constraint.id, {
            verdict: 'unsure',
            evidence: [],
            decidedBy: 'fallback',
            unsureReason: 'compile_error',
          }),
        );
        continue;
      }

      if (ask === null) {
        if (tracer !== null) {
          const tNow = now();
          await tracer.recordSpan({
            traceId,
            parentSpanId,
            submissionId: submission.id,
            jobId,
            attempt,
            stage: 'model.call',
            startedAt: tNow,
            endedAt: tNow,
            status: 'skipped',
            attributes: { constraintId: constraint.id, skipReason: 'model_off' },
          });
        }
        verdicts.push(toRow(constraint.id, modelOff));
        continue;
      }

      const runWithBudget = async () =>
        withLabBudgetLock(submission.labId, async () => {
          spentUsd = Math.max(spentUsd, await labSpentUsd(db, submission.labId));
          if (!(spentUsd < lab.costCapUsd)) {
            if (tracer !== null) {
              const tNow = now();
              await tracer.recordSpan({
                traceId,
                parentSpanId,
                submissionId: submission.id,
                jobId,
                attempt,
                stage: 'model.call',
                startedAt: tNow,
                endedAt: tNow,
                status: 'skipped',
                attributes: { constraintId: constraint.id, skipReason: 'cost_cap' },
              });
            }
            return toRow(constraint.id, {
              verdict: 'unsure',
              evidence: [],
              decidedBy: 'fallback',
              unsureReason: 'cost_cap',
            });
          }

          const invokeModel = (/** @type {string | null} */ modelSpanId) =>
            ask({
              submissionId: submission.id,
              statement: lab.statement,
              constraint,
              sourceCode: submission.sourceCode,
              identities: collected,
              apiKey,
              model,
              timeoutMs,
              callLog: recorder,
              onProviderAttempt:
                tracer === null
                  ? null
                  : async (pAttempt) => {
                      const ended = now();
                      const started = new Date(ended.getTime() - Math.max(0, pAttempt.latencyMs));
                      await tracer.recordSpan({
                        traceId,
                        parentSpanId: modelSpanId,
                        submissionId: submission.id,
                        jobId,
                        attempt,
                        stage: 'model.provider_attempt',
                        startedAt: started,
                        endedAt: ended,
                        status: pAttempt.outcome,
                        attributes: {
                          constraintId: constraint.id,
                          provider: pAttempt.provider,
                          model: pAttempt.model,
                          errorCode: pAttempt.errorCode,
                          ...(pAttempt.errorCode === 'BUDGET'
                            ? { skipReason: 'daily_budget' }
                            : {}),
                        },
                      });
                    },
              costCapUsd: lab.costCapUsd,
              spentUsd,
              now,
              callModel,
            });

          const result =
            tracer === null
              ? await invokeModel(null)
              : await tracer.withSpan(
                  {
                    traceId,
                    parentSpanId,
                    submissionId: submission.id,
                    jobId,
                    attempt,
                    stage: 'model.call',
                    attributes: { constraintId: constraint.id, model },
                  },
                  async (spanCtx) => {
                    const out = await invokeModel(spanCtx.spanId);
                    spanCtx.setAttributes({
                      verdict: out.verdict,
                      unsureReason: out.unsureReason,
                      model: out.call?.model ?? model,
                      provider: out.call?.provider ?? null,
                      tokensIn: out.call?.tokensIn ?? 0,
                      tokensOut: out.call?.tokensOut ?? 0,
                      costUsd: out.call?.costUsd ?? 0,
                    });
                    if (out.unsureReason === 'timeout') spanCtx.setStatus('timeout');
                    else if (out.unsureReason === 'model_error') spanCtx.setStatus('error');
                    return out;
                  },
                );

          if (result.call !== null) spentUsd += result.call.costUsd;
          return toRow(constraint.id, result);
        });

      verdicts.push(await runWithBudget());
    }

    return { judgeVerdict: run.verdict, testResults: run.tests, verdicts };
  };
}
