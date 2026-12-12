/**
 * In-memory state for the PA#3 web flow.
 *
 * PA#2's `src/repo/memory.js` stays untouched: the contract tests pin its
 * shape. This store is the seam the UI uses today and the Postgres repo
 * replaces later, method for method (Tùng owns the schema).
 */

import { isBanList, newSampleSeed } from '../domain/labs.js';
import { nextDecision } from '../domain/appeals.js';

/** @typedef {import('../domain/labs.js').Lab} Lab */
/** @typedef {import('../domain/labs.js').Constraint} Constraint */
/** @typedef {import('../domain/labs.js').LabTest} LabTest */
/** @typedef {import('../domain/labs.js').ConstraintInput} ConstraintInput */
/** @typedef {import('../domain/review.js').Verdict} Verdict */
/** @typedef {import('../domain/review.js').VerdictValue} VerdictValue */
/** @typedef {import('../domain/review.js').EvidenceLine} EvidenceLine */

/** @typedef {'admin' | 'ta' | 'student'} Role */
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

/**
 * The demo accounts required by `PA3.md`: one admin, two TAs in different
 * classes, and three students in the first TA's class.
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
    ],
    classes: [
      { id: 1, name: 'Lớp 1' },
      { id: 2, name: 'Lớp 2' },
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

  let nextLabId = 1;
  let nextConstraintId = 1;
  let nextSubmissionId = 1;
  let nextVerdictId = 1;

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
     * @param {{ labId: number, studentId: number, sourceCode: string, submittedAt: string }} input
     * @returns {Submission}
     */
    createSubmission({ labId, studentId, sourceCode, submittedAt }) {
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
  };
}
