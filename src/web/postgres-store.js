/**
 * Postgres-backed web store (PA#3, criteria 1 and the web half of 4).
 *
 * The UI used to be in memory (`./store.js`); this module keeps the same method
 * surface but keeps labs, submissions, verdicts and model calls in Postgres, so a
 * restart no longer loses the class and the worker can claim the job the web app
 * creates.
 *
 * The demo accounts stay in `defaultSeed()`: the `users` table has no name or
 * token column, so the seed is the single place that maps a token to an account.
 * That keeps the token out of the database and keeps the routes unchanged.
 *
 * @typedef {import('./store.js').User} User
 * @typedef {import('./store.js').ClassRoom} ClassRoom
 * @typedef {import('./store.js').Lab} Lab
 * @typedef {import('./store.js').Constraint} Constraint
 * @typedef {import('./store.js').Submission} Submission
 * @typedef {import('./store.js').Verdict} Verdict
 * @typedef {import('./store.js').ModelCall} ModelCall
 */

import { defaultSeed } from './store.js';
import { postgresAppeals } from './postgres-appeals.js';
import { isBanList, newSampleSeed } from '../domain/labs.js';
import {
  queryPostgresDashboard,
  queryPostgresLabSummary,
  upsertHttpMetricBuckets,
} from '../obs/dashboard-queries.js';
import { SLO_NAME, computeJudgeSlo, listSloAlerts } from '../obs/slo.js';
import { listHeartbeats } from '../obs/version.js';
import { enqueueJob } from '../queue/claim.js';

/** @param {string} token @returns {string} */
function emailForToken(token) {
  return `${token.replace(/-token$/, '')}@demo.leetkob`;
}

/**
 * @param {any} row
 * @returns {Lab}
 */
function toLab(row) {
  return {
    id: Number(row.id),
    classId: Number(row.class_id),
    title: String(row.title),
    statement: String(row.statement),
    tests: /** @type {Array<{ name: string, input: string, output: string }>} */ (
      row.tests_json ?? []
    ),
    constraints: [],
    createdBy: Number(row.created_by),
    createdAt: new Date(row.created_at).toISOString(),
    deadlineAt: new Date(row.deadline_at).toISOString(),
    publishedAt: row.published_at === null ? null : new Date(row.published_at).toISOString(),
    sampleSeed: Number(row.sample_seed),
  };
}

/**
 * @param {any} row
 * @returns {Verdict}
 */
function toVerdict(row) {
  return {
    id: Number(row.id),
    submissionId: Number(row.submission_id),
    constraintId: Number(row.constraint_id),
    verdict: row.verdict,
    evidence: /** @type {Array<{ line: number, text: string }>} */ (row.evidence_json ?? []),
    decidedBy: row.decided_by,
    unsureReason: row.unsure_reason,
    taDecision: row.ta_decision,
  };
}

/**
 * @param {any} row
 * @returns {Submission}
 */
function toSubmission(row) {
  return {
    id: Number(row.id),
    labId: Number(row.lab_id),
    studentId: Number(row.student_id),
    sourceCode: String(row.source_code),
    status: row.status,
    judgeVerdict: row.judge_verdict,
    counted: Boolean(row.is_counted),
    submittedAt: new Date(row.created_at).toISOString(),
    tests:
      /** @type {Array<{ name: string, verdict: 'AC' | 'WA' | 'TLE' | 'MLE' | 'RE' | 'CE' }>} */ (
        row.test_results_json ?? []
      ),
    traceId: row.trace_id ?? null,
  };
}

/**
 * @param {{
 *   db: import('../repo/db.js').Db,
 *   seed?: import('./store.js').WebSeed,
 * }} options
 * @returns {Promise<any>}
 */
export async function createPostgresWebStore({ db, seed = defaultSeed() }) {
  /** @type {Map<number, number>} */
  const classIdBySeedId = new Map();
  /** @type {Map<number, ClassRoom>} */
  const classesById = new Map();
  /** @type {Map<string, User>} */
  const usersByToken = new Map();

  // The demo accounts are configuration, not data: create them once, then read
  // their ids back. `invite_code` and `email` are the natural keys.
  await db.transaction(async (tx) => {
    for (const room of seed.classes) {
      const { rows } = await tx.query(
        `INSERT INTO classes (name, invite_code) VALUES ($1, $2)
         ON CONFLICT (invite_code) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [room.name, `demo-class-${room.id}`],
      );
      classIdBySeedId.set(room.id, Number(rows[0].id));
      classesById.set(Number(rows[0].id), { id: Number(rows[0].id), name: room.name });
    }

    for (const user of seed.users) {
      const { rows } = await tx.query(
        `INSERT INTO users (email, password_hash, role) VALUES ($1, 'demo', $2)
         ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role
         RETURNING id`,
        [emailForToken(user.token), user.role],
      );
      const id = Number(rows[0].id);
      const classId = user.classId === null ? null : (classIdBySeedId.get(user.classId) ?? null);
      if (classId !== null) {
        await tx.query(
          `INSERT INTO class_members (class_id, user_id, role_in_class)
           VALUES ($1, $2, $3) ON CONFLICT (class_id, user_id) DO NOTHING`,
          [classId, id, user.role],
        );
      }
      usersByToken.set(user.token, { ...user, id, classId });
    }
  });

  /** @param {number} labId */
  async function constraintsFor(labId) {
    const { rows } = await db.query(
      `SELECT id, text, deduction, kind, position FROM constraints
        WHERE lab_id = $1 ORDER BY position`,
      [labId],
    );
    return rows.map((row) => ({
      id: Number(row.id),
      text: String(row.text),
      deduction: Number(row.deduction),
      kind: row.kind,
      position: Number(row.position),
    }));
  }

  return {
    ...postgresAppeals(db),
    /**
     * @param {string} token
     * @returns {User | null}
     */
    findUserByToken(token) {
      return usersByToken.get(token) ?? null;
    },

    /**
     * @param {number} id
     * @returns {User | null}
     */
    findUser(id) {
      for (const user of usersByToken.values()) {
        if (user.id === id) return user;
      }
      return null;
    },

    /**
     * @param {number} id
     * @returns {ClassRoom | null}
     */
    findClass(id) {
      return classesById.get(id) ?? null;
    },

    /**
     * @param {number | null} classId `null` lists every class (admin view).
     * @returns {Promise<Lab[]>}
     */
    async listLabs(classId) {
      const { rows } = await db.query(
        'SELECT id, class_id, title, statement, tests_json, created_by, created_at, deadline_at, published_at, sample_seed FROM labs ORDER BY id DESC',
      );
      const labs = rows
        .filter((row) => classId === null || Number(row.class_id) === classId)
        .map(toLab);
      for (const lab of labs) {
        lab.constraints = await constraintsFor(lab.id);
      }
      return labs;
    },

    /**
     * @param {number} id
     * @returns {Promise<Lab | null>}
     */
    async findLab(id) {
      const { rows } = await db.query(
        'SELECT id, class_id, title, statement, tests_json, created_by, created_at, deadline_at, published_at, sample_seed FROM labs WHERE id = $1',
        [id],
      );
      const row = rows[0];
      if (!row) return null;
      const lab = toLab(row);
      lab.constraints = await constraintsFor(id);
      return lab;
    },

    /**
     * @param {{
     *   classId: number,
     *   title: string,
     *   statement: string,
     *   tests: Array<{ name: string, input: string, output: string }>,
     *   constraints: Array<{ text: string, deduction: number }>,
     *   createdBy: number,
     *   now: Date,
     *   deadlineAt?: Date,
     * }} input
     * @returns {Promise<Lab>}
     */
    async createLab({ classId, title, statement, tests, constraints, createdBy, now, deadlineAt }) {
      const effectiveDeadline = deadlineAt ?? new Date(now.getTime() + 24 * 60 * 60 * 1000);
      return db.transaction(async (tx) => {
        const { rows } = await tx.query(
          `INSERT INTO labs (class_id, title, statement, tests_json, created_by, deadline_at, sample_seed)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING id, class_id, title, statement, tests_json, created_by, created_at, deadline_at, published_at, sample_seed`,
          [
            classId,
            title,
            statement,
            JSON.stringify(tests),
            createdBy,
            effectiveDeadline.toISOString(),
            newSampleSeed(),
          ],
        );
        const lab = toLab(rows[0]);
        for (const [index, constraint] of constraints.entries()) {
          const { rows: created } = await tx.query(
            `INSERT INTO constraints (lab_id, text, deduction, kind, position)
             VALUES ($1, $2, $3, $4, $5) RETURNING id, position`,
            [
              lab.id,
              constraint.text,
              constraint.deduction,
              isBanList(constraint.text) ? 'ban_list' : 'semantic',
              index + 1,
            ],
          );
          lab.constraints.push({
            id: Number(created[0].id),
            text: constraint.text,
            deduction: constraint.deduction,
            kind: isBanList(constraint.text) ? 'ban_list' : 'semantic',
          });
        }
        return lab;
      });
    },

    /**
     * @param {number} id
     * @param {string} publishedAt
     * @returns {Promise<Lab | null>}
     */
    async publishLab(id, publishedAt) {
      await db.query('UPDATE labs SET published_at = COALESCE(published_at, $2) WHERE id = $1', [
        id,
        publishedAt,
      ]);
      return this.findLab(id);
    },

    /**
     * @param {{ labId?: number, studentId?: number }} [filter]
     * @returns {Promise<Submission[]>}
     */
    async listSubmissions(filter = {}) {
      const conditions = [];
      /** @type {unknown[]} */
      const params = [];
      if (filter.labId !== undefined) {
        params.push(filter.labId);
        conditions.push(`lab_id = $${params.length}`);
      }
      if (filter.studentId !== undefined) {
        params.push(filter.studentId);
        conditions.push(`student_id = $${params.length}`);
      }
      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const { rows } = await db.query(
        `SELECT id, lab_id, student_id, source_code, status, judge_verdict, is_counted, created_at, test_results_json
           FROM submissions ${where} ORDER BY id`,
        params,
      );
      return rows.map(toSubmission);
    },

    /**
     * Only transfer the history table's columns, even for large source files.
     * @param {number} labId
     * @param {number} studentId
     * @returns {Promise<ReturnType<ReturnType<typeof import('./store.js').createWebStore>['listStudentHistory']>>}
     */
    async listStudentHistory(labId, studentId) {
      const { rows } = await db.query(
        `SELECT id, status, is_counted, created_at, octet_length(source_code) AS source_bytes,
                COALESCE(jsonb_array_length(test_results_json), 0) AS test_count,
                (SELECT count(*)::int FROM jsonb_array_elements(test_results_json) AS test
                  WHERE test->>'verdict' = 'AC') AS passed
           FROM submissions WHERE lab_id = $1 AND student_id = $2 ORDER BY id DESC`,
        [labId, studentId],
      );
      return rows.map((row) => ({
        id: Number(row.id),
        status: row.status,
        counted: Boolean(row.is_counted),
        submittedAt: new Date(row.created_at).toISOString(),
        sourceBytes: Number(row.source_bytes),
        testCount: Number(row.test_count),
        passed: Number(row.passed),
      }));
    },

    /**
     * @param {number} id
     * @returns {Promise<Submission | null>}
     */
    async findSubmission(id) {
      const { rows } = await db.query(
        'SELECT id, lab_id, student_id, source_code, status, judge_verdict, is_counted, created_at, test_results_json FROM submissions WHERE id = $1',
        [id],
      );
      return rows[0] ? toSubmission(rows[0]) : null;
    },

    /** Read only the fields needed by a poll, without loading source or lab tests.
     * @param {number} id */
    async readJudgeStatus(id) {
      const { rows } = await db.query(
        `SELECT s.student_id, s.status, s.judge_verdict, s.is_counted, s.test_results_json,
                l.class_id, l.published_at
           FROM submissions s JOIN labs l ON l.id = s.lab_id WHERE s.id = $1`,
        [id],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        studentId: Number(row.student_id),
        classId: Number(row.class_id),
        status: row.status,
        judgeVerdict: row.judge_verdict,
        tests: row.test_results_json ?? [],
        counted: row.is_counted,
        publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
      };
    },

    /**
     * Only the last submission of a student in a lab is counted (FAQ-02), and the
     * new one is queued for the worker in the same transaction.
     *
     * @param {{ labId: number, studentId: number, sourceCode: string, submittedAt: string, traceId?: string | null }} input
     * @returns {Promise<Submission>}
     */
    async createSubmission({ labId, studentId, sourceCode, traceId = null }) {
      return db.transaction(async (tx) => {
        await tx.query(
          'UPDATE submissions SET is_counted = false WHERE lab_id = $1 AND student_id = $2',
          [labId, studentId],
        );
        const { rows } = await tx.query(
          `INSERT INTO submissions (lab_id, student_id, source_code, is_counted, trace_id)
           VALUES ($1, $2, $3, true, $4)
           RETURNING id, lab_id, student_id, source_code, status, judge_verdict,
                     is_counted, created_at, test_results_json, trace_id`,
          [labId, studentId, sourceCode, traceId],
        );
        const submission = toSubmission(rows[0]);
        await enqueueJob(tx, submission.id);
        return submission;
      });
    },

    /**
     * @param {{
     *   submissionId: number,
     *   constraintId: number,
     *   verdict: Verdict['verdict'],
     *   evidence?: Array<{ line: number, text: string }>,
     *   decidedBy?: Verdict['decidedBy'],
     *   unsureReason?: string | null,
     * }} input
     * @returns {Promise<Verdict>}
     */
    async addVerdict({
      submissionId,
      constraintId,
      verdict,
      evidence = [],
      decidedBy = 'fallback',
      unsureReason = null,
    }) {
      const { rows } = await db.query(
        `INSERT INTO verdicts (submission_id, constraint_id, verdict, evidence_json, decided_by, unsure_reason)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (submission_id, constraint_id) DO UPDATE
           SET verdict = EXCLUDED.verdict,
               evidence_json = EXCLUDED.evidence_json,
               decided_by = EXCLUDED.decided_by,
               unsure_reason = EXCLUDED.unsure_reason
         RETURNING id, submission_id, constraint_id, verdict, evidence_json, decided_by, unsure_reason, ta_decision`,
        [submissionId, constraintId, verdict, JSON.stringify(evidence), decidedBy, unsureReason],
      );
      return toVerdict(rows[0]);
    },

    /**
     * @param {number} submissionId
     * @returns {Promise<Verdict[]>}
     */
    async listVerdictsForSubmission(submissionId) {
      const { rows } = await db.query(
        `SELECT id, submission_id, constraint_id, verdict, evidence_json, decided_by, unsure_reason, ta_decision
           FROM verdicts WHERE submission_id = $1 ORDER BY constraint_id`,
        [submissionId],
      );
      return rows.map(toVerdict);
    },

    /**
     * @param {number} labId
     * @returns {Promise<Verdict[]>}
     */
    async listVerdictsForLab(labId) {
      const { rows } = await db.query(
        `SELECT v.id, v.submission_id, v.constraint_id, v.verdict, v.evidence_json,
                v.decided_by, v.unsure_reason, v.ta_decision
           FROM verdicts v JOIN submissions s ON s.id = v.submission_id
          WHERE s.lab_id = $1 AND s.is_counted AND (s.judge_verdict IS NULL OR s.judge_verdict = 'AC')
          ORDER BY v.submission_id, v.constraint_id`,
        [labId],
      );
      return rows.map(toVerdict);
    },

    /**
     * @param {number} id
     * @returns {Promise<Verdict | null>}
     */
    async findVerdict(id) {
      const { rows } = await db.query(
        'SELECT id, submission_id, constraint_id, verdict, evidence_json, decided_by, unsure_reason, ta_decision FROM verdicts WHERE id = $1',
        [id],
      );
      return rows[0] ? toVerdict(rows[0]) : null;
    },

    /** @param {number} submissionId */
    async reviewReasons(submissionId) {
      const { rows } = await db.query(
        `SELECT DISTINCT ON (h.verdict_id) h.verdict_id,h.reason FROM review_history h
        JOIN verdicts v ON v.id=h.verdict_id WHERE v.submission_id=$1 ORDER BY h.verdict_id,h.id DESC`,
        [submissionId],
      );
      return new Map(rows.map((r) => [Number(r.verdict_id), String(r.reason)]));
    },

    /**
     * The TA's decision replaces the model's evidence on a violation; a `pass` keeps
     * the evidence the TA saw while reviewing.
     *
     * @param {number} id
     * @param {'pass' | 'violation'} decision
     * @param {Array<{ line: number, text: string }>} evidence
     * @param {{actorId:number,decidedAt:string,reason:string}} [review]
     * @returns {Promise<Verdict | null>}
     */
    async decideVerdict(id, decision, evidence, review) {
      return db.transaction(async (tx) => {
        const { rows: current } = await tx.query(
          `SELECT v.ta_decision,l.published_at FROM verdicts v
        JOIN submissions s ON s.id=v.submission_id JOIN labs l ON l.id=s.lab_id
        WHERE v.id=$1 FOR UPDATE OF l,v`,
          [id],
        );
        if (!current[0] || current[0].published_at !== null) return null;
        if (review)
          await tx.query(
            `INSERT INTO review_history(verdict_id,actor_id,decided_at,previous_decision,decision,reason)
        VALUES ($1,$2,$3,$4,$5,$6)`,
            [id, review.actorId, review.decidedAt, current[0].ta_decision, decision, review.reason],
          );
        const { rows } = await tx.query(
          `UPDATE verdicts
            SET ta_decision = $2,
                reviewed = true,
                evidence_json = CASE WHEN $2 = 'violation' THEN $3::jsonb ELSE evidence_json END
          WHERE id = $1
          RETURNING id, submission_id, constraint_id, verdict, evidence_json, decided_by, unsure_reason, ta_decision`,
          [id, decision, JSON.stringify(evidence)],
        );
        return rows[0] ? toVerdict(rows[0]) : null;
      });
    },

    /**
     * @param {ModelCall} call
     * @returns {Promise<void>}
     */
    async addModelCall(call) {
      await db.query(
        `INSERT INTO model_calls
           (submission_id, constraint_id, provider, model, provider_request_id,
            tokens_in, tokens_out, latency_ms, cost_usd, outcome)
         VALUES ($1, $2, 'google', $3, $4, $5, $6, $7, $8, 'answered')`,
        [
          call.submissionId,
          call.constraintId,
          call.model,
          call.requestId,
          call.tokensIn,
          call.tokensOut,
          call.latencyMs,
          call.costUsd,
        ],
      );
    },

    /**
     * @param {number} labId
     * @returns {Promise<ModelCall[]>}
     */
    async listModelCalls(labId) {
      const { rows } = await db.query(
        `SELECT c.id, c.submission_id, c.constraint_id, c.model, c.provider_request_id,
                c.tokens_in, c.tokens_out, c.latency_ms, c.cost_usd, c.created_at
           FROM model_calls c JOIN submissions s ON s.id = c.submission_id
          WHERE s.lab_id = $1 ORDER BY c.id`,
        [labId],
      );
      return rows.map((row) => ({
        id: Number(row.id),
        submissionId: Number(row.submission_id),
        constraintId: Number(row.constraint_id),
        model: String(row.model),
        requestId: row.provider_request_id === null ? '' : String(row.provider_request_id),
        tokensIn: Number(row.tokens_in ?? 0),
        tokensOut: Number(row.tokens_out ?? 0),
        latencyMs: Number(row.latency_ms ?? 0),
        costUsd: Number(row.cost_usd ?? 0),
        at: new Date(row.created_at).toISOString(),
      }));
    },

    /**
     * @param {import('../obs/logger.js').OpsLogEntry} entry
     * @returns {Promise<void>}
     */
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

    /**
     * @param {{ submissionId?: number | null, traceId?: string | null, level?: string | null, limit?: number }} [filter]
     * @returns {Promise<Array<import('../obs/logger.js').OpsLogEntry & { id: number }>>}
     */
    async queryOpsLogs(filter = {}) {
      const scoped =
        filter.submissionId != null || (filter.traceId != null && filter.traceId !== '');
      const defaultLimit = scoped ? 2000 : 200;
      const limit = Math.min(5000, Math.max(1, filter.limit ?? defaultLimit));
      /** @type {string[]} */
      const conditions = [];
      /** @type {any[]} */
      const params = [];
      if (filter.submissionId != null) {
        params.push(filter.submissionId);
        conditions.push(`submission_id = $${params.length}`);
      }
      if (filter.traceId != null && filter.traceId !== '') {
        params.push(filter.traceId);
        conditions.push(`trace_id = $${params.length}`);
      }
      if (filter.level != null && filter.level !== '') {
        params.push(filter.level);
        conditions.push(`level = $${params.length}`);
      }
      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      params.push(limit);
      const { rows } = await db.query(
        `SELECT id, ts, level, service, event, trace_id, submission_id, lab_id, job_id, attempt, fields_json
           FROM ops_logs ${where} ORDER BY ts DESC, id DESC LIMIT $${params.length}`,
        params,
      );
      return rows
        .map((row) => ({
          id: Number(row.id),
          ts: new Date(row.ts).toISOString(),
          level: row.level,
          service: row.service,
          event: String(row.event),
          traceId: row.trace_id ?? null,
          submissionId: row.submission_id === null ? null : Number(row.submission_id),
          labId: row.lab_id === null ? null : Number(row.lab_id),
          jobId: row.job_id === null ? null : Number(row.job_id),
          attempt: row.attempt === null ? null : Number(row.attempt),
          fields: row.fields_json ?? {},
        }))
        .reverse();
    },

    /**
     * @param {import('../obs/trace.js').TraceSpan} span
     * @returns {Promise<void>}
     */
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

    /**
     * @param {{ submissionId?: number | null, traceId?: string | null }} [filter]
     * @returns {Promise<Array<import('../obs/trace.js').TraceSpan & { id: number }>>}
     */
    async queryTraceSpans(filter = {}) {
      /** @type {string[]} */
      const conditions = [];
      /** @type {any[]} */
      const params = [];
      if (filter.submissionId != null) {
        params.push(filter.submissionId);
        conditions.push(`submission_id = $${params.length}`);
      }
      if (filter.traceId != null && filter.traceId !== '') {
        params.push(filter.traceId);
        conditions.push(`trace_id = $${params.length}`);
      }
      const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const { rows } = await db.query(
        `SELECT id, trace_id, span_id, parent_span_id, submission_id, job_id, attempt,
                service, stage, started_at, ended_at, duration_ms, status, attributes_json
           FROM trace_spans ${where} ORDER BY started_at ASC, id ASC LIMIT 2000`,
        params,
      );
      return rows.map((row) => ({
        id: Number(row.id),
        traceId: String(row.trace_id),
        spanId: String(row.span_id),
        parentSpanId: row.parent_span_id ?? null,
        submissionId: row.submission_id === null ? null : Number(row.submission_id),
        jobId: row.job_id === null ? null : Number(row.job_id),
        attempt: Number(row.attempt ?? 1),
        service: row.service,
        stage: String(row.stage),
        startedAt: new Date(row.started_at).toISOString(),
        endedAt: new Date(row.ended_at).toISOString(),
        durationMs: Number(row.duration_ms),
        status: row.status,
        attributes: row.attributes_json ?? {},
      }));
    },

    /**
     * @param {import('../obs/http-metrics.js').HttpMetricBucket[]} buckets
     * @returns {Promise<void>}
     */
    async recordHttpMetrics(buckets) {
      await upsertHttpMetricBuckets(db, buckets);
    },

    /**
     * @param {{ from: string, to: string, labId?: number | null, now?: () => Date }} filter
     */
    async queryDashboard(filter) {
      return queryPostgresDashboard(db, filter);
    },

    /**
     * @param {{ labId: number, from?: string | null, to?: string | null }} filter
     */
    async queryLabSummary(filter) {
      return queryPostgresLabSummary(db, filter);
    },

    /**
     * Pure read-only SLO status for GET /ops/api/slo & GET /ops/dashboard.
     * @param {{ now?: () => Date }} [options]
     */
    async querySloStatus({ now = () => new Date() } = {}) {
      const current = await computeJudgeSlo(db, { now });
      const alerts = await listSloAlerts(db, 50);
      const heartbeats = await listHeartbeats(db);
      return { sloName: SLO_NAME, current, alerts, heartbeats };
    },
  };
}
