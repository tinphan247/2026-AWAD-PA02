/**
 * Mark deductions for LeeTKOB (PA#4, guardrail 5: the model never changes a mark).
 *
 * A deduction comes from a constraint the TA has decided as `violation`, and
 * from nothing else. The model's own verdict (`verdict`, `decidedBy: 'model'`)
 * is advice for the TA queue; it is ignored here, so it can neither add nor
 * remove marks, and the student sees a deduction only after a TA decided it.
 */

/**
 * @typedef {{
 *   constraintId: number,
 *   verdict: 'pass' | 'violation' | 'unsure',
 *   taDecision: 'pass' | 'violation' | null,
 * }} ScoredVerdict
 */

/**
 * Marks to subtract for one submission: each constraint counts at most once,
 * only when the TA decided `violation`, and the total is never below zero.
 *
 * @param {ScoredVerdict[]} verdicts
 * @param {Array<{ id: number, deduction: number }>} constraints
 * @returns {number}
 */
export function totalDeduction(verdicts, constraints) {
  const violated = new Set(
    verdicts.filter((verdict) => verdict.taDecision === 'violation').map((v) => v.constraintId),
  );

  let total = 0;
  for (const constraint of constraints) {
    if (!violated.has(constraint.id)) continue;
    // A malformed deduction (NaN, negative) must not raise or lower the mark.
    if (Number.isFinite(constraint.deduction) && constraint.deduction > 0) {
      total += constraint.deduction;
    }
  }
  return total;
}
