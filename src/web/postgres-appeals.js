import { nextDecision } from '../domain/appeals.js';

/** @typedef {import('../domain/appeals.js').Appeal} Appeal */

/**
 * @param {import('../repo/db.js').Queryable} db
 * @param {'submission'|'lab'|'appeal'} scope
 * @param {number} id
 * @returns {Promise<Appeal[]>}
 */
async function read(db, scope, id) {
  const filter = { submission: 'a.submission_id', lab: 's.lab_id', appeal: 'a.id' }[scope];
  const { rows } = await db.query(
    `SELECT a.*,e.actor_id,e.reason,e.decided_at,e.action,e.before_score,e.after_score
FROM appeals a JOIN submissions s ON s.id=a.submission_id
LEFT JOIN appeal_events e ON e.appeal_id=a.id
WHERE ${filter}=$1 ORDER BY a.id,(e.action='corrected')`,
    [id],
  );
  /** @type {Map<number,Appeal>} */
  const result = new Map();
  for (const row of rows) {
    const key = Number(row.id);
    let appeal = result.get(key);
    if (!appeal) {
      appeal = {
        id: key,
        submissionId: Number(row.submission_id),
        constraintId: Number(row.constraint_id),
        createdAt: new Date(row.created_at).toISOString(),
        explanation: row.explanation,
        events: [],
      };
      result.set(key, appeal);
    }
    if (row.action)
      appeal.events.push({
        action: row.action,
        actorId: Number(row.actor_id),
        reason: row.reason,
        decidedAt: new Date(row.decided_at).toISOString(),
        before: Number(row.before_score),
        after: Number(row.after_score),
      });
  }
  return [...result.values()];
}

/** @param {import('../repo/db.js').Db} db */
export function postgresAppeals(db) {
  return {
    /** @param {number} submissionId */
    listAppeals(submissionId) {
      return read(db, 'submission', submissionId);
    },
    /** @param {number} labId */
    listLabAppeals(labId) {
      return read(db, 'lab', labId);
    },
    /** @param {number} id */
    async findAppeal(id) {
      return (await read(db, 'appeal', id))[0] ?? null;
    },
    /** @param {import('../domain/appeals.js').Request} input */
    async createAppeal(input) {
      const { rows } = await db.query(
        `INSERT INTO appeals(submission_id,constraint_id,explanation,created_at)
      VALUES ($1,$2,$3,$4) ON CONFLICT (submission_id,constraint_id) DO NOTHING RETURNING id`,
        [input.submissionId, input.constraintId, input.explanation, input.createdAt],
      );
      return rows[0] ? { ...input, id: Number(rows[0].id), events: [] } : null;
    },
    /** @param {number} id @param {import('../domain/appeals.js').Decision} decision */
    async decideAppeal(id, decision) {
      return db.transaction(async (tx) => {
        // Serialize *all* score changes on one submission, even for different deductions.
        const { rows } = await tx.query(
          `SELECT s.id,s.lab_id FROM submissions s JOIN appeals a ON a.submission_id=s.id
        WHERE a.id=$1 FOR UPDATE OF s`,
          [id],
        );
        if (!rows[0]) return null;
        const subId = Number(rows[0].id);
        const appeals = await read(tx, 'submission', subId);
        const appeal = appeals.find((a) => a.id === id);
        if (!appeal) return null;
        const { rows: items } = await tx.query(
          `SELECT c.id,c.deduction,v.ta_decision,v.verdict
        FROM constraints c JOIN verdicts v ON v.constraint_id=c.id
        WHERE c.lab_id=$1 AND v.submission_id=$2`,
          [rows[0].lab_id, subId],
        );
        const event = nextDecision(
          appeal,
          decision,
          appeals,
          items.map((r) => ({
            constraintId: Number(r.id),
            taDecision: r.ta_decision,
            verdict: r.verdict,
          })),
          items.map((r) => ({ id: Number(r.id), deduction: Number(r.deduction) })),
        );
        if (!event) return null;
        await tx.query(
          `INSERT INTO appeal_events(appeal_id,action,actor_id,reason,decided_at,before_score,after_score)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`,
          [
            id,
            event.action,
            event.actorId,
            event.reason,
            event.decidedAt,
            event.before,
            event.after,
          ],
        );
        return event;
      });
    },
  };
}
