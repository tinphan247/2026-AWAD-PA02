import test from 'node:test';
import assert from 'node:assert/strict';

import { createWebStore } from '../../src/web/store.js';
import { createPostgresWebStore } from '../../src/web/postgres-store.js';
import { createTestDb } from '../queue/helpers.js';

/** @param {{ id: number, classId: number | null }} ta @param {string} title */
function labInput(ta, title) {
  return {
    classId: /** @type {number} */ (ta.classId),
    title,
    statement: 'S',
    tests: [],
    constraints: [{ text: 'Use a stable algorithm.', deduction: 2 }],
    createdBy: ta.id,
    now: new Date(),
  };
}

/** @param {number} seed */
function assertSeed(seed) {
  assert.ok(Number.isSafeInteger(seed) && seed >= 0 && seed < 2 ** 31, `bad sample seed ${seed}`);
}

test('memory store: every new lab gets a server-generated sample seed', () => {
  const store = createWebStore();
  const ta = store.findUserByToken('ta1-token');
  assert.ok(ta);

  const seeds = new Set();
  for (let index = 0; index < 20; index += 1) {
    const lab = store.createLab(labInput(ta, `lab-${index}`));
    assertSeed(lab.sampleSeed);
    assert.equal(store.findLab(lab.id)?.sampleSeed, lab.sampleSeed);
    seeds.add(lab.sampleSeed);
  }
  assert.ok(seeds.size >= 2, '20 labs should not all share one seed');
});

test('postgres store: the sample seed is stored per lab and read back unchanged', async () => {
  const db = await createTestDb();
  const store = await createPostgresWebStore({ db });
  const ta = store.findUserByToken('ta1-token');
  assert.ok(ta);

  const created = await store.createLab(labInput(ta, 'seeded'));
  assertSeed(created.sampleSeed);

  const found = await store.findLab(created.id);
  assert.equal(found?.sampleSeed, created.sampleSeed);

  const listed = await store.listLabs(/** @type {number} */ (ta.classId));
  assert.equal(listed[0]?.sampleSeed, created.sampleSeed);

  const { rows } = await db.query('SELECT sample_seed FROM labs WHERE id = $1', [created.id]);
  assert.equal(Number(rows[0]?.sample_seed), created.sampleSeed);

  await db.close();
});
