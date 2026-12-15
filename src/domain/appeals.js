import { totalDeduction } from './scoring.js';

/**
 * @typedef {{submissionId:number,constraintId:number,explanation:string,createdAt:string}} Request
 * @typedef {{action:'accepted'|'rejected'|'corrected',actorId:number,reason:string,decidedAt:string}} Decision
 * @typedef {Decision & {before:number,after:number}} Entry
 * @typedef {Request & {id:number,events:Entry[]}} Appeal
 * @typedef {{id:number,deduction:number}} Deduction
 * @typedef {{constraintId:number,taDecision:'pass'|'violation'|null, verdict:'pass'|'violation'|'unsure'}} Verdict
 */
export const APPEAL_WINDOW = 7 * 24 * 60 * 60 * 1000;

/** @param {Appeal} appeal */
export function removed(appeal) {
  return appeal.events.some((event) => event.action !== 'rejected');
}

/** @param {Verdict[]} verdicts @param {Deduction[]} constraints @param {Appeal[]} appeals */
export function publishedScore(verdicts, constraints, appeals) {
  const excluded = new Set(appeals.filter(removed).map((a) => a.constraintId));
  const total = totalDeduction(
    verdicts.filter((v) => !excluded.has(v.constraintId)),
    constraints,
  );
  const cents = Math.round(total * 100);
  return { total: cents / 100, score: Math.max(0, 1000 - cents) / 100 };
}

/** @param {Appeal} appeal @param {Decision} decision @param {Appeal[]} appeals @param {Verdict[]} verdicts @param {Deduction[]} constraints
 * @returns {Entry|null}
 */
export function nextDecision(appeal, decision, appeals, verdicts, constraints) {
  const correction = decision.action === 'corrected';
  const allowed = correction
    ? appeal.events.length === 1 && appeal.events[0]?.action === 'rejected'
    : appeal.events.length === 0;
  if (!allowed || !decision.reason.trim()) return null;
  const before = publishedScore(verdicts, constraints, appeals).score;
  const after =
    decision.action === 'rejected'
      ? before
      : publishedScore(
          verdicts.filter((v) => v.constraintId !== appeal.constraintId),
          constraints,
          appeals,
        ).score;
  return { ...decision, before, after };
}
