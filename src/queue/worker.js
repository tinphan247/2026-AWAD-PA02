/**
 * Worker loop (PA#3, criterion 2): claim one job at a time, hand the
 * submission to the judge (sandbox, then hard rules, then the model), and
 * store the result exactly once. The judge is injected so the queue can be
 * tested without Docker or a model.
 */

import { runWithLogContext } from '../obs/logger.js';
import { redactString } from '../obs/redact.js';
import { newSpanId } from '../obs/trace.js';
import {
  DEFAULT_LEASE_MS,
  DEFAULT_MAX_ATTEMPTS,
  claimJob,
  completeJob,
  extendLease,
  releaseJob,
} from './claim.js';

/**
 * @typedef {{
 *   id: number,
 *   labId: number,
 *   sourceCode: string,
 *   traceId?: string | null,
 *   constraints: Array<{ id: number, text: string, kind: string, deduction: number }>,
 *   identities?: string[],
 *   studentName?: string,
 *   studentId?: number | string,
 * }} SubmissionToJudge
 *
 * @typedef {(submission: SubmissionToJudge, trace?: { tracer: ReturnType<typeof import('../obs/trace.js').createTraceRecorder> | null, parentSpanId: string | null }) => Promise<import('./claim.js').JudgeResult>} Judge
 *
 * @typedef {{
 *   db: import('../repo/db.js').Db,
 *   workerId: string,
 *   judge: Judge,
 *   leaseMs?: number,
 *   maxAttempts?: number,
 *   logger?: ReturnType<typeof import('../obs/logger.js').createLogger> | null,
 *   tracer?: ReturnType<typeof import('../obs/trace.js').createTraceRecorder> | null,
 * }} WorkerOptions
 */

/**
 * Claim and judge at most one job.
 *
 * - `idle`: nothing to claim;
 * - `done`: judged and stored;
 * - `lost`: judged, but another worker had taken the job, so nothing stored;
 * - `retry`: the judge failed, the job is queued again;
 * - `failed`: the judge failed on the last attempt.
 *
 * @param {WorkerOptions} options
 * @returns {Promise<'idle' | 'done' | 'lost' | 'retry' | 'failed'>}
 */
export async function processNextJob({
  db,
  workerId,
  judge,
  leaseMs = DEFAULT_LEASE_MS,
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
  logger = null,
  tracer = null,
}) {
  const job = await claimJob(db, workerId, { leaseMs, maxAttempts });
  if (!job) return 'idle';

  // Keep the lease while the judge runs (compile, tests and model calls can
  // outlast one lease).
  const heartbeat = setInterval(
    () => {
      extendLease(db, job, workerId, leaseMs).catch(() => {});
    },
    Math.max(10, Math.floor(leaseMs / 3)),
  );

  /** @type {import('../obs/logger.js').LogContext} */
  let ctx = {
    traceId: null,
    submissionId: job.submissionId,
    labId: null,
    jobId: job.id,
    attempt: job.attempts,
  };

  try {
    const submission = await loadSubmission(db, job.submissionId);
    const traceId = submission.traceId ?? `job-${job.id}`;
    ctx = {
      traceId,
      submissionId: job.submissionId,
      labId: submission.labId,
      jobId: job.id,
      attempt: job.attempts,
    };

    if (tracer !== null && job.queuedAt && job.claimedAt) {
      await tracer.recordSpan({
        traceId,
        submissionId: job.submissionId,
        jobId: job.id,
        attempt: job.attempts,
        stage: 'queue.wait',
        startedAt: job.queuedAt,
        endedAt: job.claimedAt,
        status: 'ok',
        attributes: { workerId },
      });
    }

    return await runWithLogContext(ctx, async () => {
      logger?.info('job.claimed', { workerId });
      const runAttempt = async (/** @type {string | null} */ parentSpanId) => {
        const result = await judge(submission, { tracer, parentSpanId });
        clearInterval(heartbeat);
        const save = () => completeJob(db, job, workerId, result);
        const saved =
          tracer !== null
            ? await tracer.withSpan(
                {
                  traceId,
                  parentSpanId,
                  submissionId: job.submissionId,
                  jobId: job.id,
                  attempt: job.attempts,
                  stage: 'db.save_verdict',
                },
                save,
              )
            : await save();
        logger?.info(saved ? 'job.completed' : 'job.lost', {
          workerId,
          judgeVerdict: result.judgeVerdict,
        });
        return saved ? 'done' : 'lost';
      };

      if (tracer === null) return runAttempt(null);
      return tracer.withSpan(
        {
          traceId,
          submissionId: job.submissionId,
          jobId: job.id,
          attempt: job.attempts,
          stage: 'worker.job',
          attributes: { workerId },
        },
        async (spanCtx) => {
          const outcome = await runAttempt(spanCtx.spanId);
          spanCtx.setAttributes({ outcome, spanRef: newSpanId() });
          return outcome;
        },
      );
    });
  } catch (error) {
    clearInterval(heartbeat);
<<<<<<< HEAD
    const message = redactString(error instanceof Error ? error.message : String(error));
    const status = await releaseJob(db, job, workerId, message, { maxAttempts });
    logger?.warn(status === 'failed' ? 'job.failed' : 'job.retry_scheduled', {
      submissionId: job.submissionId,
      jobId: job.id,
      attempt: job.attempts,
      workerId,
      error: message,
=======
    const message = error instanceof Error ? error.message : String(error);
    return await runWithLogContext(ctx, async () => {
      const status = await releaseJob(db, job, workerId, message, { maxAttempts });
      logger?.warn(status === 'failed' ? 'job.failed' : 'job.retry_scheduled', {
        workerId,
        error: message,
      });
      if (status === 'failed') return 'failed';
      return status === 'queued' ? 'retry' : 'lost';
>>>>>>> tung/pa5-ops-dashboard
    });
  }
}

/**
 * Poll until `signal` aborts. After each empty poll the wait doubles, up to
 * `maxIdleDelayMs`, so an idle worker stops querying the database every
 * second (Neon's free plan only scales to zero after 5 idle minutes).
 *
 * @param {WorkerOptions & {
 *   pollIntervalMs?: number,
 *   maxIdleDelayMs?: number,
 *   concurrency?: number,
 *   signal?: AbortSignal,
 *   log?: Pick<Console, 'error'>,
 *   onJobProcessed?: (outcome: 'done' | 'lost' | 'retry' | 'failed') => Promise<void> | void,
 * }} options
 * @returns {Promise<void>}
 */
export async function runWorker({
  pollIntervalMs = 1000,
  maxIdleDelayMs = 30_000,
  concurrency = 1,
  signal,
  log = console,
  onJobProcessed,
  ...options
}) {
  const lanes = Math.max(1, Math.min(8, Math.floor(concurrency)));

  async function runLoop(/** @type {string} */ laneWorkerId) {
    let idlePolls = 0;
    while (!signal?.aborted) {
      /** @type {'idle' | 'done' | 'lost' | 'retry' | 'failed'} */
      let outcome;
      try {
        outcome = await processNextJob({ ...options, workerId: laneWorkerId });
      } catch (error) {
        // Database unreachable (e.g. a cold start): back off and try again.
        log.error(`worker ${laneWorkerId}: poll failed:`, error);
        outcome = 'idle';
      }
      if (outcome !== 'idle') {
        idlePolls = 0;
        if (onJobProcessed) {
          try {
            await onJobProcessed(outcome);
          } catch {
            // Best-effort post-job hook (heartbeat/SLO) must not stop the worker loop.
          }
        }
        continue;
      }
      await wait(idleDelay(idlePolls, { pollIntervalMs, maxIdleDelayMs }), signal);
      idlePolls += 1;
    }
  }

  if (lanes === 1) {
    await runLoop(options.workerId);
    return;
  }
  await Promise.all(
    Array.from({ length: lanes }, (_, idx) => runLoop(`${options.workerId}#${idx + 1}`)),
  );
}

/**
 * @param {number} idlePolls empty polls in a row so far
 * @param {{ pollIntervalMs: number, maxIdleDelayMs: number }} options
 * @returns {number}
 */
export function idleDelay(idlePolls, { pollIntervalMs, maxIdleDelayMs }) {
  return Math.min(maxIdleDelayMs, pollIntervalMs * 2 ** Math.min(idlePolls, 30));
}

/**
 * @param {import('../repo/db.js').Queryable} db
 * @param {number} submissionId
 * @returns {Promise<SubmissionToJudge>}
 */
async function loadSubmission(db, submissionId) {
  const { rows } = await db.query(
    'SELECT id, lab_id, source_code, trace_id FROM submissions WHERE id = $1',
    [submissionId],
  );
  const row = rows[0];
  if (!row) throw new Error(`submission ${submissionId} not found`);
  const constraints = await db.query(
    `SELECT id, text, kind, deduction FROM constraints WHERE lab_id = $1 ORDER BY position`,
    [row.lab_id],
  );
  return {
    id: Number(row.id),
    labId: Number(row.lab_id),
    sourceCode: row.source_code,
    traceId: row.trace_id ?? null,
    constraints: constraints.rows.map((c) => ({
      id: Number(c.id),
      text: c.text,
      kind: c.kind,
      deduction: Number(c.deduction),
    })),
  };
}

/**
 * @param {number} ms
 * @param {AbortSignal} [signal]
 * @returns {Promise<void>}
 */
function wait(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
    function done() {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    }
  });
}
