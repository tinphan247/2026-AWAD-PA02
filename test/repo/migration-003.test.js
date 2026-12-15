import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

import { migrate } from '../../src/repo/migrate.js';
import { createTestDb, seedLab } from '../queue/helpers.js';

test('migration 003: new labs get a default integer sample_seed', async () => {
  const db = await createTestDb();
  const ids = await seedLab(db);
  const { rows } = await db.query('SELECT sample_seed FROM labs WHERE id = $1', [ids.lab]);
  assert.equal(rows.length, 1);
  const seed = Number(rows[0]?.sample_seed);
  assert.ok(Number.isSafeInteger(seed) && seed >= 0);
  await db.close();
});

test('migration 003: an explicit sample_seed is preserved', async () => {
  const db = await createTestDb();
  const ids = await seedLab(db);
  const { rows: labRows } = await db.query('SELECT class_id FROM labs WHERE id = $1', [ids.lab]);
  const classId = Number(labRows[0]?.class_id);
  await db.query(
    `INSERT INTO labs (class_id, title, statement, tests_json, deadline_at, created_by, sample_seed)
     VALUES ($1, 'Seeded', 'S', '[]'::jsonb, now() + interval '1 day', $2, 123456)`,
    [classId, ids.ta],
  );
  const { rows } = await db.query(`SELECT sample_seed FROM labs WHERE title = 'Seeded'`);
  assert.equal(Number(rows[0]?.sample_seed), 123456);
  await db.close();
});

test('migration 003: existing labs created before 003 receive a sample_seed on migrate', async () => {
  const pg = new PGlite();
  /** @type {import('../../src/repo/db.js').Db & { close: () => Promise<void> }} */
  const db = {
    query: async (text, params) => pg.query(text, params),
    exec: async (text) => pg.exec(text),
    transaction: async (fn) =>
      pg.transaction(async (tx) =>
        fn({
          query: async (text, params) => tx.query(text, params),
          exec: async (text) => tx.exec(text),
        }),
      ),
    close: async () => pg.close(),
  };

  const fullDir = new URL('../../db/migrations/', import.meta.url);
  await db.exec(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       name text PRIMARY KEY,
       applied_at timestamptz NOT NULL DEFAULT now()
     )`,
  );
  for (const name of ['001_init.sql', '002_compile_error_reason.sql']) {
    const sql = await readFile(new URL(name, fullDir), 'utf8');
    await db.exec(sql);
    await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [name]);
  }

  const { rows: cls } = await db.query(
    `INSERT INTO classes (name, invite_code) VALUES ('C1', 'INV1') RETURNING id`,
  );
  const { rows: usr } = await db.query(
    `INSERT INTO users (email, password_hash, role) VALUES ('ta@x.edu', 'hash', 'ta') RETURNING id`,
  );
  await db.query(
    `INSERT INTO labs (class_id, title, statement, tests_json, deadline_at, created_by)
     VALUES ($1, 'Pre-003 Lab', 'S', '[]'::jsonb, now() + interval '1 day', $2)`,
    [cls[0].id, usr[0].id],
  );

  const applied = await migrate(db);
  assert.deepEqual(applied, [
    '003_lab_sample_seed.sql',
    '004_observability.sql',
    '005_trace_spans.sql',
    '006_http_metrics.sql',
    '007_slo_and_heartbeats.sql',
    '008_appeals.sql',
    '009_jobs_queued_at.sql',
  ]);

  const { rows } = await db.query(`SELECT sample_seed FROM labs WHERE title = 'Pre-003 Lab'`);
  const seed = Number(rows[0]?.sample_seed);
  assert.ok(Number.isSafeInteger(seed) && seed >= 0);
  await db.close();
});
