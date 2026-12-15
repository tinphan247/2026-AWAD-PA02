/**
 * In-memory state for the PA#3 web flow.
 *
 * PA#2's `src/repo/memory.js` stays untouched: the contract tests pin its
 * shape. This store is the seam the UI uses today and the Postgres repo
 * replaces later, method for method (Tùng owns the schema).
 */

import { isBanList, newSampleSeed } from '../domain/labs.js';
import { nextDecision } from '../domain/appeals.js';
import { summarizeLatencies } from '../obs/dashboard-queries.js';
import { SLO_NAME } from '../obs/slo.js';

/** @typedef {import('../domain/labs.js').Lab} Lab */
/** @typedef {import('../domain/labs.js').Constraint} Constraint */
/** @typedef {import('../domain/labs.js').LabTest} LabTest */
/** @typedef {import('../domain/labs.js').ConstraintInput} ConstraintInput */
/** @typedef {import('../domain/review.js').Verdict} Verdict */
/** @typedef {import('../domain/review.js').VerdictValue} VerdictValue */
/** @typedef {import('../domain/review.js').EvidenceLine} EvidenceLine */

/** @typedef {'admin' | 'ta' | 'student' | 'observer'} Role */
/** @typedef {{ id: number, name: string, role: Role, classId: number | null, token: string }} User */
/** @typedef {{ id: number, name: string }} ClassRoom */
/** @typedef {{ name: string, verdict: 'AC' | 'WA' | 'TLE' | 'MLE' | 'RE' | 'CE' }} TestResult */
/**
 * @typedef {{
 *   id: number,
 *   labId: number,
 *   studentId: number,
 *   sourceCode: string,
 *   status: 'queued' | 'judging' | 'judged' | 'error',
 *   judgeVerdict: TestResult['verdict'] | null,
 *   counted: boolean,
 *   submittedAt: string,
 *   tests: TestResult[],
 *   traceId?: string | null,
 * }} Submission
 */

/**
 * @typedef {{
 *   id: number,
 *   submissionId: number,
 *   constraintId: number,
 *   model: string,
 *   requestId: string,
 *   tokensIn: number,
 *   tokensOut: number,
 *   latencyMs: number,
 *   costUsd: number,
 *   at: string,
 * }} ModelCall
 */

/** @typedef {{ users: User[], classes: ClassRoom[] }} WebSeed */

/** Students in the PA5 C4 load class: `load01-token` … `load80-token`. */
export const LOAD_STUDENT_COUNT = 80;
const LOAD_CLASS_ID = 3;

/**
 * PA5 C4 accounts: a separate class with its own TA, so the load run never
 * mixes into class 1 used for the C2 walkthrough. On a deployment they log in
 * only when `MARKING_ACCOUNTS` maps a private token to each alias.
 *
 * @returns {User[]}
 */
function loadTestUsers() {
  /** @type {User[]} */
  const users = [
    {
      id: 9,
      name: 'Trợ giảng lớp kiểm thử tải',
      role: 'ta',
      classId: LOAD_CLASS_ID,
      token: 'load-ta-token',
    },
  ];
  for (let i = 1; i <= LOAD_STUDENT_COUNT; i += 1) {
    const n = String(i).padStart(2, '0');
    users.push({
      id: 9 + i,
      name: `Sinh viên tải ${n}`,
      role: 'student',
      classId: LOAD_CLASS_ID,
      token: `load${n}-token`,
    });
  }
  return users;
}

/**
 * The demo accounts required by `PA3.md`: one admin, two TAs in different
 * classes, and three students in the first TA's class. Then the PA5 load class.
 *
 * @returns {WebSeed}
 */
export function defaultSeed() {
  return {
    users: [
      { id: 1, name: 'Quản trị viên', role: 'admin', classId: null, token: 'admin-token' },
      { id: 2, name: 'Trợ giảng lớp 1', role: 'ta', classId: 1, token: 'ta1-token' },
      { id: 3, name: 'Trợ giảng lớp 2', role: 'ta', classId: 2, token: 'ta2-token' },
      { id: 4, name: 'Phan Trung Tín', role: 'student', classId: 1, token: 'sv1-token' },
      { id: 5, name: 'Sinh viên 2', role: 'student', classId: 1, token: 'sv2-token' },
      { id: 6, name: 'Sinh viên 3', role: 'student', classId: 1, token: 'sv3-token' },
      { id: 7, name: 'Sinh viên lớp 2', role: 'student', classId: 2, token: 'sv4-token' },
      { id: 8, name: 'Quan sát viên', role: 'observer', classId: null, token: 'observer-token' },
      ...loadTestUsers(),
    ],
    classes: [
      { id: 1, name: 'Lớp 1' },
      { id: 2, name: 'Lớp 2' },
      { id: LOAD_CLASS_ID, name: 'Lớp kiểm thử tải' },
    ],
  };
}

/**
 * @param {{ seed?: WebSeed }} [options]
 */
export function createWebStore({ seed = defaultSeed() } = {}) {
  /** @type {Map<number, User>} */
  const users = new Map(seed.users.map((user) => [user.id, { ...user }]));
  /** @type {Map<string, number>} */
  const tokens = new Map(seed.users.map((user) => [user.token, user.id]));
  /** @type {Map<number, ClassRoom>} */
  const classes = new Map(seed.classes.map((room) => [room.id, { ...room }]));
  /** @type {Map<number, Lab>} */
  const labs = new Map();
  /** @type {Submission[]} */
  const submissions = [];
  /** @type {Verdict[]} */
  const verdicts = [];
  /** @type {ModelCall[]} */
  const modelCalls = [];
  /** @type {import('../domain/appeals.js').Appeal[]} */
  const appeals = [];
  /** @type {Array<{verdictId:number,actorId:number,decidedAt:string,reason:string,previousDecision:Verdict['taDecision'],decision:string}>} */
  const reviews = [];
  /** @type {Array<import('../obs/logger.js').OpsLogEntry & { id: number }>} */
  const opsLogs = [];
  /** @type {Array<import('../obs/trace.js').TraceSpan & { id: number }>} */
  const traceSpans = [];
  /** @type {import('../obs/http-metrics.js').HttpMetricBucket[]} */
  const httpMetrics = [];

  let nextLabId = 1;
  let nextConstraintId = 1;
  let nextSubmissionId = 1;
  let nextVerdictId = 1;
  let nextOpsLogId = 1;
  let nextSpanId = 1;

  return {
    /** @param {number} submissionId */
    listAppeals(submissionId) {
      return appeals.filter((a) => a.submissionId === submissionId);
    },
    /** @param {number} labId */
    listLabAppeals(labId) {
      const ids = new Set(submissions.filter((s) => s.labId === labId).map((s) => s.id));
      return appeals.filter((a) => ids.has(a.submissionId));
    },
    /** @param {number} id */
    findAppeal(id) {
      return appeals.find((a) => a.id === id) ?? null;
    },
    /** @param {import('../domain/appeals.js').Request} input
     * @returns {import('../domain/appeals.js').Appeal|null} */
    createAppeal(input) {
      if (
        appeals.some(
          (a) => a.submissionId === input.submissionId && a.constraintId === input.constraintId,
        )
      )
        return null;
      const appeal = { ...input, id: appeals.length + 1, events: [] };
      appeals.push(appeal);
      return appeal;
    },
    /** @param {number} id @param {import('../domain/appeals.js').Decision} decision */
    decideAppeal(id, decision) {
      const appeal = this.findAppeal(id);
      if (!appeal) return null;
      const sub = this.findSubmission(appeal.submissionId);
      const lab = sub && labs.get(sub.labId);
      if (!lab) return null;
      const event = nextDecision(
        appeal,
        decision,
        this.listAppeals(sub.id),
        this.listVerdictsForSubmission(sub.id),
        lab.constraints,
      );
      if (event) appeal.events.push(event);
      return event;
    },
    /**
     * @param {string} token
     * @returns {User | null}
     */
    findUserByToken(token) {
      const id = tokens.get(token);
      return id === undefined ? null : (users.get(id) ?? null);
    },

    /**
     * @param {number} id
     * @returns {User | null}
     */
    findUser(id) {
      return users.get(id) ?? null;
    },

    /**
     * @param {number} id
     * @returns {ClassRoom | null}
     */
    findClass(id) {
      return classes.get(id) ?? null;
    },

    /**
     * @param {number | null} classId `null` lists every class (admin view).
     * @returns {Lab[]}
     */
    listLabs(classId) {
      return [...labs.values()]
        .filter((lab) => classId === null || lab.classId === classId)
        .sort((a, b) => b.id - a.id);
    },

    /**
     * @param {number} id
     * @returns {Lab | null}
     */
    findLab(id) {
      return labs.get(id) ?? null;
    },

    /**
     * @param {{
     *   classId: number,
     *   title: string,
     *   statement: string,
     *   tests: LabTest[],
     *   constraints: ConstraintInput[],
     *   createdBy: number,
     *   now: Date,
     *   deadlineAt?: Date,
     * }} input
     * @returns {Lab}
     */
    createLab({ classId, title, statement, tests, constraints, createdBy, now, deadlineAt }) {
      /** @type {Constraint[]} */
      const storedConstraints = constraints.map((constraint) => {
        const id = nextConstraintId;
        nextConstraintId += 1;
        return {
          id,
          text: constraint.text,
          deduction: constraint.deduction,
          kind: isBanList(constraint.text) ? 'ban_list' : 'semantic',
        };
      });

      const effectiveDeadline = deadlineAt ?? new Date(now.getTime() + 24 * 60 * 60 * 1000);

      /** @type {Lab} */
      const lab = {
        id: nextLabId,
        classId,
        title,
        statement,
        tests,
        constraints: storedConstraints,
        createdBy,
        createdAt: now.toISOString(),
        deadlineAt: effectiveDeadline.toISOString(),
        publishedAt: null,
        sampleSeed: newSampleSeed(),
      };

      nextLabId += 1;
      labs.set(lab.id, lab);
      return lab;
    },

    /**
     * @param {number} id
     * @param {string} publishedAt
     * @returns {Lab | null}
     */
    publishLab(id, publishedAt) {
      const lab = labs.get(id) ?? null;
      if (lab === null) return null;
      if (lab.publishedAt === null) {
        lab.publishedAt = publishedAt;
      }
      return lab;
    },

    /**
     * @param {{ labId?: number, studentId?: number }} [filter]
     * @returns {Submission[]}
     */
    listSubmissions(filter = {}) {
      return submissions.filter(
        (submission) =>
          (filter.labId === undefined || submission.labId === filter.labId) &&
          (filter.studentId === undefined || submission.studentId === filter.studentId),
      );
    },

    /** @param {number} labId @param {number} studentId */
    listStudentHistory(labId, studentId) {
      return this.listSubmissions({ labId, studentId })
        .sort((a, b) => b.id - a.id)
        .map(({ id, status, counted, submittedAt, tests, sourceCode }) => ({
          id,
          status,
          counted,
          submittedAt,
          sourceBytes: Buffer.byteLength(sourceCode, 'utf8'),
          testCount: tests.length,
          passed: tests.filter((test) => test.verdict === 'AC').length,
        }));
    },

    /**
     * @param {number} id
     * @returns {Submission | null}
     */
    findSubmission(id) {
      return submissions.find((submission) => submission.id === id) ?? null;
    },

    /** @param {number} id */
    readJudgeStatus(id) {
      const sub = this.findSubmission(id);
      const lab = sub && labs.get(sub.labId);
      if (!sub || !lab) return null;
      const { studentId, status, judgeVerdict, tests, counted } = sub;
      return {
        studentId,
        status,
        judgeVerdict,
        tests,
        counted,
        classId: lab.classId,
        publishedAt: lab.publishedAt,
      };
    },

    /**
     * Only the last submission of a student in a lab is counted (FAQ-02).
     *
     * @param {{ labId: number, studentId: number, sourceCode: string, submittedAt: string, traceId?: string | null }} input
     * @returns {Submission}
     */
    createSubmission({ labId, studentId, sourceCode, submittedAt, traceId = null }) {
      for (const previous of submissions) {
        if (previous.labId === labId && previous.studentId === studentId) {
          previous.counted = false;
        }
      }

      /** @type {Submission} */
      const submission = {
        id: nextSubmissionId,
        labId,
        studentId,
        sourceCode,
        status: 'queued',
        judgeVerdict: null,
        counted: true,
        submittedAt,
        tests: [],
        traceId,
      };

      nextSubmissionId += 1;
      submissions.push(submission);
      return submission;
    },

    /**
     * Upsert one verdict. The Postgres table has a unique
     * `(submission_id, constraint_id)`, so a retried worker overwrites rather
     * than duplicates.
     *
     * @param {{
     *   submissionId: number,
     *   constraintId: number,
     *   verdict: VerdictValue,
     *   evidence?: EvidenceLine[],
     *   decidedBy?: Verdict['decidedBy'],
     *   unsureReason?: string | null,
     * }} input
     * @returns {Verdict}
     */
    addVerdict({
      submissionId,
      constraintId,
      verdict,
      evidence = [],
      decidedBy = 'pending',
      unsureReason = null,
    }) {
      const existing = verdicts.find(
        (entry) => entry.submissionId === submissionId && entry.constraintId === constraintId,
      );

      if (existing !== undefined) {
        existing.verdict = verdict;
        existing.evidence = evidence;
        existing.decidedBy = decidedBy;
        existing.unsureReason = unsureReason;
        return existing;
      }

      /** @type {Verdict} */
      const stored = {
        id: nextVerdictId,
        submissionId,
        constraintId,
        verdict,
        evidence,
        decidedBy,
        unsureReason,
        taDecision: null,
      };

      nextVerdictId += 1;
      verdicts.push(stored);
      return stored;
    },

    /**
     * @param {number} submissionId
     * @returns {Verdict[]}
     */
    listVerdictsForSubmission(submissionId) {
      return verdicts.filter((verdict) => verdict.submissionId === submissionId);
    },

    /**
     * @param {number} labId
     * @returns {Verdict[]}
     */
    listVerdictsForLab(labId) {
      const ids = new Set(
        submissions
          .filter(
            (submission) =>
              submission.labId === labId &&
              submission.counted &&
              (!submission.judgeVerdict || submission.judgeVerdict === 'AC'),
          )
          .map((submission) => submission.id),
      );
      return verdicts.filter((verdict) => ids.has(verdict.submissionId));
    },

    /**
     * @param {number} id
     * @returns {Verdict | null}
     */
    findVerdict(id) {
      return verdicts.find((verdict) => verdict.id === id) ?? null;
    },

    /** @param {number} submissionId */
    reviewReasons(submissionId) {
      const ids = new Set(verdicts.filter((v) => v.submissionId === submissionId).map((v) => v.id));
      return new Map(
        reviews.filter((r) => ids.has(r.verdictId)).map((r) => [r.verdictId, r.reason]),
      );
    },

    /**
     * @param {number} id
     * @param {'pass' | 'violation'} decision
     * @param {EvidenceLine[]} evidence
     * @param {{actorId:number,decidedAt:string,reason:string}} [review]
     * @returns {Verdict | null}
     */
    decideVerdict(id, decision, evidence, review) {
      const verdict = verdicts.find((entry) => entry.id === id);
      if (verdict === undefined) return null;
      const sub = this.findSubmission(verdict.submissionId);
      if (!sub || labs.get(sub.labId)?.publishedAt !== null) return null;
      if (review)
        reviews.push({ ...review, verdictId: id, previousDecision: verdict.taDecision, decision });

      verdict.taDecision = decision;
      if (decision === 'violation') verdict.evidence = evidence;
      return verdict;
    },

    /**
     * @param {ModelCall} call
     * @returns {void}
     */
    addModelCall(call) {
      modelCalls.push(call);
    },

    /**
     * @param {number} labId
     * @returns {ModelCall[]}
     */
    listModelCalls(labId) {
      const ids = new Set(
        submissions
          .filter((submission) => submission.labId === labId)
          .map((submission) => submission.id),
      );
      return modelCalls.filter((call) => ids.has(call.submissionId));
    },

    /**
     * @param {import('../obs/logger.js').OpsLogEntry} entry
     * @returns {void}
     */
    appendOpsLog(entry) {
      opsLogs.push({ ...entry, id: nextOpsLogId });
      nextOpsLogId += 1;
    },

    /**
     * @param {{ submissionId?: number | null, traceId?: string | null, level?: string | null, limit?: number }} [filter]
     * @returns {Array<import('../obs/logger.js').OpsLogEntry & { id: number }>}
     */
    queryOpsLogs(filter = {}) {
      const limit = Math.min(200, Math.max(1, filter.limit ?? 100));
      const matched = opsLogs.filter(
        (entry) =>
          (filter.submissionId == null || entry.submissionId === filter.submissionId) &&
          (filter.traceId == null || entry.traceId === filter.traceId) &&
          (filter.level == null || entry.level === filter.level),
      );
      return matched.slice(-limit);
    },

    /**
     * @param {import('../obs/trace.js').TraceSpan} span
     * @returns {void}
     */
    appendTraceSpan(span) {
      traceSpans.push({ ...span, id: nextSpanId });
      nextSpanId += 1;
    },

    /**
     * @param {{ submissionId?: number | null, traceId?: string | null }} [filter]
     * @returns {Array<import('../obs/trace.js').TraceSpan & { id: number }>}
     */
    queryTraceSpans(filter = {}) {
      return traceSpans
        .filter(
          (span) =>
            (filter.submissionId == null || span.submissionId === filter.submissionId) &&
            (filter.traceId == null || span.traceId === filter.traceId),
        )
        .sort((a, b) => a.startedAt.localeCompare(b.startedAt) || a.id - b.id);
    },

    /**
     * @param {import('../obs/http-metrics.js').HttpMetricBucket[]} buckets
     * @returns {void}
     */
    recordHttpMetrics(buckets) {
      for (const b of buckets) {
        const existing = httpMetrics.find(
          (e) =>
            e.bucketTs === b.bucketTs && e.routeGroup === b.routeGroup && e.method === b.method,
        );
        if (existing) {
          existing.reqCount += b.reqCount;
          existing.err4xxCount += b.err4xxCount;
          existing.err5xxCount += b.err5xxCount;
          existing.latencySumMs += b.latencySumMs;
          existing.latencyMaxMs = Math.max(existing.latencyMaxMs, b.latencyMaxMs);
        } else {
          httpMetrics.push({ ...b });
        }
      }
    },

    /**
     * In-memory fallback for /ops/dashboard when running without Postgres.
     * @param {{ from: string, to: string, labId?: number | null }} filter
     */
    queryDashboard({ from, to, labId = null }) {
      const fromMs = Date.parse(from);
      const toMs = Date.parse(to);
      const windowMin = Math.max(1, (toMs - fromMs) / 60_000);
      const buckets = httpMetrics.filter((b) => {
        const t = Date.parse(b.bucketTs);
        return t >= fromMs - 60_000 && t <= toMs;
      });
      let totalRequests = 0;
      let err4xx = 0;
      let err5xx = 0;
      let latSum = 0;
      let maxLatencyMs = 0;
      for (const b of buckets) {
        totalRequests += b.reqCount;
        err4xx += b.err4xxCount;
        err5xx += b.err5xxCount;
        latSum += b.latencySumMs;
        maxLatencyMs = Math.max(maxLatencyMs, b.latencyMaxMs);
      }
      const matchedSubs = submissions.filter((s) => {
        const t = Date.parse(s.submittedAt);
        return t >= fromMs && t <= toMs && (labId === null || s.labId === labId);
      });
      const subIds = new Set(matchedSubs.map((s) => s.id));
      const matchedCalls = modelCalls.filter((c) => subIds.has(c.submissionId));
      const matchedVerdicts = verdicts.filter((v) => subIds.has(v.submissionId));
      const unsureVerdicts = matchedVerdicts.filter((v) => v.verdict === 'unsure').length;
      const labList = [...labs.values()]
        .filter((l) => labId === null || l.id === labId)
        .map((l) => {
          const lSubIds = new Set(matchedSubs.filter((s) => s.labId === l.id).map((s) => s.id));
          const lCalls = matchedCalls.filter((c) => lSubIds.has(c.submissionId));
          const spentUsd = lCalls.reduce((acc, c) => acc + c.costUsd, 0);
          return {
            labId: l.id,
            title: l.title,
            submissionsCount: lSubIds.size,
            distinctModelSubmissions: new Set(lCalls.map((c) => c.submissionId)).size,
            modelCalls: lCalls.length,
            spentUsd,
            costCapUsd: 1,
            capUsagePct: Math.min(100, spentUsd * 100),
          };
        });
      return {
        filter: { from, to, labId },
        http: {
          totalRequests,
          rpm: Number((totalRequests / windowMin).toFixed(2)),
          err4xx,
          err5xx,
          errorRate4xx: totalRequests > 0 ? err4xx / totalRequests : 0,
          errorRate5xx: totalRequests > 0 ? err5xx / totalRequests : 0,
          avgLatencyMs: totalRequests > 0 ? Math.round(latSum / totalRequests) : 0,
          maxLatencyMs,
          series: [],
        },
        queue: {
          queuedCount: submissions.filter((s) => s.status === 'queued').length,
          claimedCount: submissions.filter((s) => s.status === 'judging').length,
          failedCount: submissions.filter((s) => s.status === 'error').length,
          oldestQueuedAgeSec: 0,
        },
        latency: {
          judgeMs: summarizeLatencies([]),
          e2eMs: summarizeLatencies([]),
        },
        model: {
          totalCalls: matchedCalls.length,
          answeredCalls: matchedCalls.length,
          errorCalls: 0,
          timeoutCalls: 0,
          latencyP50Ms: 0,
          latencyP95Ms: 0,
          byModel: [],
        },
        quality: {
          totalVerdicts: matchedVerdicts.length,
          unsureVerdicts,
          unsureRate: matchedVerdicts.length > 0 ? unsureVerdicts / matchedVerdicts.length : 0,
          unsureByReason: [],
          distinctModelSubmissions: new Set(matchedCalls.map((c) => c.submissionId)).size,
          labs: labList,
        },
      };
    },

    /**
     * @param {{ labId: number, from?: string | null, to?: string | null }} filter
     */
    queryLabSummary({ labId }) {
      const lab = labs.get(labId) ?? null;
      if (!lab) return null;
      const subs = submissions.filter((s) => s.labId === labId);
      const subIds = new Set(subs.map((s) => s.id));
      const calls = modelCalls.filter((c) => subIds.has(c.submissionId));
      return {
        labId: lab.id,
        title: lab.title,
        receivedCount: subs.length,
        judgedCount: subs.filter((s) => s.status === 'judged').length,
        errorCount: subs.filter((s) => s.status === 'error').length,
        queuedCount: subs.filter((s) => s.status === 'queued').length,
        judgingCount: subs.filter((s) => s.status === 'judging').length,
        distinctModelSubmissions: new Set(calls.map((c) => c.submissionId)).size,
        modelCallsTotal: calls.length,
        modelCallsAnswered: calls.length,
        modelCallsFailed: 0,
        modelCallsTimeout: 0,
        unsureCount: verdicts.filter((v) => subIds.has(v.submissionId) && v.verdict === 'unsure')
          .length,
        costUsd: calls.reduce((acc, c) => acc + c.costUsd, 0),
        costCapUsd: 1,
        firstReceivedAt: subs[0]?.submittedAt ?? null,
        lastJudgedAt: null,
        queueDrainedAt: null,
        e2eLatencyMs: { p50: 0, p95: 0 },
      };
    },

    querySloStatus() {
      return {
        sloName: SLO_NAME,
        current: {
          sloName: SLO_NAME,
          status: /** @type {'insufficient_data' | 'ok' | 'breached'} */ ('insufficient_data'),
          sliRatio: null,
          thresholdRatio: 0.95,
          eligibleCount: 0,
          goodCount: 0,
          badCount: 0,
          windowStart: new Date(Date.now() - 15 * 60_000).toISOString(),
          windowEnd: new Date(Date.now() - 60_000).toISOString(),
        },
        alerts: [],
        heartbeats: [],
      };
    },
  };
}
