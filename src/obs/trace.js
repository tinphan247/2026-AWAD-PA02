/**
 * Distributed trace span recorder (PA5_PLAN.md G2).
 * Records redacted timing spans across web -> queue -> worker -> model -> DB.
 */

import { randomBytes } from 'node:crypto';

import { redactFields } from './redact.js';

/**
 * @typedef {'ok' | 'error' | 'timeout' | 'skipped'} SpanStatus
 *
 * @typedef {{
 *   id?: number,
 *   traceId: string,
 *   spanId: string,
 *   parentSpanId: string | null,
 *   submissionId: number | null,
 *   jobId: number | null,
 *   attempt: number,
 *   service: 'web' | 'worker',
 *   stage: string,
 *   startedAt: string,
 *   endedAt: string,
 *   durationMs: number,
 *   status: SpanStatus,
 *   attributes: Record<string, any>,
 * }} TraceSpan
 */

/**
 * Generate a 16-hex-character span ID.
 * @returns {string}
 */
export function newSpanId() {
  return randomBytes(8).toString('hex');
}

/**
 * Create a Postgres-backed trace span sink for the worker process.
 *
 * @param {import('../repo/db.js').Queryable} db
 * @returns {{ appendTraceSpan: (span: TraceSpan) => Promise<void> }}
 */
export function createPostgresTraceStore(db) {
  return {
    async appendTraceSpan(span) {
      await db.query(
        `INSERT INTO trace_spans
           (trace_id, span_id, parent_span_id, submission_id, job_id, attempt,
            service, stage, started_at, ended_at, duration_ms, status, attributes_json)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          span.traceId,
          span.spanId,
          span.parentSpanId,
          span.submissionId,
          span.jobId,
          span.attempt,
          span.service,
          span.stage,
          span.startedAt,
          span.endedAt,
          span.durationMs,
          span.status,
          JSON.stringify(span.attributes),
        ],
      );
    },
  };
}

/**
 * @param {{
 *   service: 'web' | 'worker',
 *   store?: { appendTraceSpan?: (span: TraceSpan) => Promise<void> | void } | null,
 *   now?: () => Date,
 * }} options
 */
export function createTraceRecorder({ service, store = null, now = () => new Date() }) {
  /**
   * @param {{
   *   traceId: string,
   *   spanId?: string,
   *   parentSpanId?: string | null,
   *   submissionId?: number | null,
   *   jobId?: number | null,
   *   attempt?: number,
   *   stage: string,
   *   startedAt: string | Date,
   *   endedAt: string | Date,
   *   status?: SpanStatus,
   *   attributes?: Record<string, any>,
   * }} input
   * @returns {Promise<TraceSpan>}
   */
  async function recordSpan({
    traceId,
    spanId = newSpanId(),
    parentSpanId = null,
    submissionId = null,
    jobId = null,
    attempt = 1,
    stage,
    startedAt,
    endedAt,
    status = 'ok',
    attributes = {},
  }) {
    const startMs = startedAt instanceof Date ? startedAt.getTime() : Date.parse(startedAt);
    const endMs = endedAt instanceof Date ? endedAt.getTime() : Date.parse(endedAt);
    const span = {
      traceId,
      spanId,
      parentSpanId,
      submissionId,
      jobId,
      attempt,
      service,
      stage,
      startedAt: new Date(startMs).toISOString(),
      endedAt: new Date(endMs).toISOString(),
      durationMs: Math.max(0, Math.round(endMs - startMs)),
      status,
      attributes: redactFields(attributes) ?? {},
    };
    if (store !== null && typeof store.appendTraceSpan === 'function') {
      try {
        await store.appendTraceSpan(span);
      } catch {
        // Best-effort tracing: never fail a request or job if trace persistence fails.
      }
    }
    return span;
  }

  /**
   * @template T
   * @param {{
   *   traceId: string,
   *   parentSpanId?: string | null,
   *   submissionId?: number | null,
   *   jobId?: number | null,
   *   attempt?: number,
   *   stage: string,
   *   attributes?: Record<string, any>,
   * }} meta
   * @param {(spanCtx: { spanId: string, setAttributes: (extra: Record<string, any>) => void, setStatus: (s: SpanStatus) => void }) => Promise<T>} fn
   * @returns {Promise<T>}
   */
  async function withSpan(meta, fn) {
    const spanId = newSpanId();
    const startedAt = now();
    /** @type {Record<string, any>} */
    const attrs = { ...(meta.attributes ?? {}) };
    /** @type {SpanStatus} */
    let status = 'ok';
    try {
      return await fn({
        spanId,
        setAttributes(extra) {
          Object.assign(attrs, extra);
        },
        setStatus(s) {
          status = s;
        },
      });
    } catch (error) {
      const code = /** @type {any} */ (error)?.code;
      status = code === 'TIMEOUT' ? 'timeout' : 'error';
      attrs.error = error instanceof Error ? error.message : String(error);
      throw error;
    } finally {
      await recordSpan({
        ...meta,
        spanId,
        startedAt,
        endedAt: now(),
        status,
        attributes: attrs,
      });
    }
  }

  return { recordSpan, withSpan };
}
