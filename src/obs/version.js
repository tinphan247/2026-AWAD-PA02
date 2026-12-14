/**
 * Build SHA & service heartbeat helpers (PA5_PLAN.md G4 & C1).
 */

/**
 * Resolve the running commit SHA from standard deployment env vars.
 * @returns {string}
 */
export function resolveBuildSha() {
  const raw = process.env.RENDER_GIT_COMMIT || process.env.BUILD_SHA || '';
  const trimmed = raw.trim();
  return trimmed === '' ? 'dev' : trimmed.slice(0, 12);
}

/**
 * @param {import('../repo/db.js').Queryable} db
 * @param {{
 *   instanceId: string,
 *   service: 'web' | 'worker',
 *   buildSha: string,
 *   startedAt: Date | string,
 *   seenAt: Date | string,
 *   meta?: Record<string, unknown>,
 * }} entry
 * @returns {Promise<void>}
 */
export async function upsertHeartbeat(
  db,
  { instanceId, service, buildSha, startedAt, seenAt, meta = {} },
) {
  const startIso = startedAt instanceof Date ? startedAt.toISOString() : startedAt;
  const seenIso = seenAt instanceof Date ? seenAt.toISOString() : seenAt;
  await db.query(
    `INSERT INTO service_heartbeats (instance_id, service, build_sha, started_at, seen_at, meta_json)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (instance_id) DO UPDATE SET
       service = EXCLUDED.service,
       build_sha = EXCLUDED.build_sha,
       started_at = EXCLUDED.started_at,
       seen_at = EXCLUDED.seen_at,
       meta_json = EXCLUDED.meta_json`,
    [instanceId, service, buildSha, startIso, seenIso, JSON.stringify(meta)],
  );
}

/**
 * @param {import('../repo/db.js').Queryable} db
 * @returns {Promise<Array<{ instanceId: string, service: string, buildSha: string, startedAt: string, seenAt: string, meta: Record<string, any> }>>}
 */
export async function listHeartbeats(db) {
  const { rows } = await db.query(
    `SELECT instance_id, service, build_sha, started_at, seen_at, meta_json
       FROM service_heartbeats
      ORDER BY service ASC, seen_at DESC`,
  );
  return rows.map((row) => ({
    instanceId: String(row.instance_id),
    service: String(row.service),
    buildSha: String(row.build_sha),
    startedAt: new Date(row.started_at).toISOString(),
    seenAt: new Date(row.seen_at).toISOString(),
    meta: row.meta_json ?? {},
  }));
}
