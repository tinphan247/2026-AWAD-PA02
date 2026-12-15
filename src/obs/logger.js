/**
 * Structured NDJSON logger with AsyncLocalStorage correlation context and
 * best-effort persistence into ops_logs (PA5_PLAN.md G1).
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { randomBytes } from 'node:crypto';

import { redactFields } from './redact.js';

/**
 * @typedef {{
 *   traceId?: string | null,
 *   submissionId?: number | null,
 *   labId?: number | null,
 *   jobId?: number | null,
 *   attempt?: number | null,
 * }} LogContext
 */

/**
 * @typedef {{
 *   ts: string,
 *   level: 'info' | 'warn' | 'error',
 *   service: 'web' | 'worker',
 *   event: string,
 *   traceId: string | null,
 *   submissionId: number | null,
 *   labId: number | null,
 *   jobId: number | null,
 *   attempt: number | null,
 *   fields: Record<string, any>,
 * }} OpsLogEntry
 */

/** @type {AsyncLocalStorage<LogContext>} */
const contextStorage = new AsyncLocalStorage();

/**
 * Generate a 32-hex-character trace ID.
 * @returns {string}
 */
export function newTraceId() {
  return randomBytes(16).toString('hex');
}

/**
 * Run `fn` with correlation context merged onto the active context.
 *
 * @template T
 * @param {LogContext} ctx
 * @param {() => T} fn
 * @returns {T}
 */
export function runWithLogContext(ctx, fn) {
  const parent = contextStorage.getStore() ?? {};
  return contextStorage.run({ ...parent, ...ctx }, fn);
}

/**
 * Read the current correlation context, if any.
 * @returns {LogContext}
 */
export function currentLogContext() {
  return contextStorage.getStore() ?? {};
}

/**
 * Create a Postgres-backed ops log sink for worker or standalone scripts.
 *
 * @param {import('../repo/db.js').Queryable} db
 * @returns {{ appendOpsLog: (entry: OpsLogEntry) => Promise<void> }}
 */
export function createPostgresOpsLogStore(db) {
  return {
    async appendOpsLog(entry) {
      await db.query(
        `INSERT INTO ops_logs
           (ts, level, service, event, trace_id, submission_id, lab_id, job_id, attempt, fields_json)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          entry.ts,
          entry.level,
          entry.service,
          entry.event,
          entry.traceId,
          entry.submissionId,
          entry.labId,
          entry.jobId,
          entry.attempt,
          JSON.stringify(entry.fields),
        ],
      );
    },
  };
}

/**
 * @param {{
 *   service: 'web' | 'worker',
 *   buildSha?: string,
 *   stream?: { write: (chunk: string) => unknown } | null,
 *   store?: { appendOpsLog?: (entry: OpsLogEntry) => Promise<void> | void } | null,
 *   now?: () => Date,
 * }} options
 */
export function createLogger({
  service,
  buildSha = process.env.RENDER_GIT_COMMIT || process.env.BUILD_SHA || 'dev',
  stream = process.stdout,
  store = null,
  now = () => new Date(),
}) {
  /** @type {Set<Promise<void>>} */
  const pending = new Set();

  /**
   * @param {'info' | 'warn' | 'error'} level
   * @param {string} event
   * @param {Record<string, any>} [rawFields]
   */
  function emit(level, event, rawFields = {}) {
    const ctx = currentLogContext();
    const {
      traceId = ctx.traceId ?? null,
      submissionId = ctx.submissionId ?? null,
      labId = ctx.labId ?? null,
      jobId = ctx.jobId ?? null,
      attempt = ctx.attempt ?? null,
      ...rest
    } = rawFields;

    const cleanFields = redactFields(rest);
    const ts = now().toISOString();

    if (stream !== null) {
      const line = JSON.stringify({
        ts,
        level,
        service,
        buildSha,
        event,
        traceId,
        submissionId,
        labId,
        jobId,
        attempt,
        ...cleanFields,
      });
      try {
        stream.write(`${line}\n`);
      } catch {
        // Ignore stdout write errors so logging never breaks request/job flow.
      }
    }

    if (store !== null && typeof store.appendOpsLog === 'function') {
      const entry = {
        ts,
        level,
        service,
        event,
        traceId: traceId ?? null,
        submissionId: submissionId ?? null,
        labId: labId ?? null,
        jobId: jobId ?? null,
        attempt: attempt ?? null,
        fields: cleanFields,
      };
      const task = Promise.resolve()
        .then(() => store.appendOpsLog?.(entry))
        .catch(() => {
          // Best-effort persistence: DB failure must never fail a submission or job.
        })
        .finally(() => {
          pending.delete(task);
        });
      pending.add(task);
    }
  }

  return {
    /** @param {string} event @param {Record<string, any>} [fields] */
    info: (event, fields) => emit('info', event, fields),
    /** @param {string} event @param {Record<string, any>} [fields] */
    warn: (event, fields) => emit('warn', event, fields),
    /** @param {string} event @param {Record<string, any>} [fields] */
    error: (event, fields) => emit('error', event, fields),
    /** Wait for all in-flight log writes to settle. */
    async flush() {
      await Promise.all([...pending]);
    },
  };
}
