import test from 'node:test';
import assert from 'node:assert/strict';

import { judgeConstraint } from '../../src/model/judge.js';
import { createJudge } from '../../src/judge/pipeline.js';
import { createTestDb, seedLab } from '../queue/helpers.js';

// Guardrail 4 (cost cap): once a lab has spent its cap, no further model call
// is made; the pair becomes `unsure` with reason `cost_cap` so a TA decides it.
// The cap fails closed: a cap or a spend that is not a number never lets a call
// through. The model is faked, so no network.

const SOURCE = ['int main() {', '  return 0;', '}'].join('\n');
const CONSTRAINT = { id: 2, text: 'Use only constant extra memory.' };
const PASS_REPLY = JSON.stringify({ verdict: 'pass', evidence: [], reason: '' });

/** @param {number} tokensIn @param {number} tokensOut */
function reply(tokensIn = 10, tokensOut = 2) {
  return { text: PASS_REPLY, requestId: 'req', tokensIn, tokensOut, latencyMs: 1 };
}

/** @param {{ costCapUsd?: number, spentUsd?: number }} limits */
async function judgeWithLimits(limits) {
  let calls = 0;
  const result = await judgeConstraint({
    submissionId: 1,
    statement: 'Sort the array.',
    constraint: CONSTRAINT,
    sourceCode: SOURCE,
    apiKey: 'test-key',
    model: 'gemini-2.5-flash',
    ...limits,
    callModel: async () => {
      calls += 1;
      return reply();
    },
  });
  return { result, calls };
}

for (const [
  name,
  limits,
] of /** @type {Array<[string, { costCapUsd?: number, spentUsd?: number }]>} */ ([
  ['spend equal to the cap', { costCapUsd: 0.01, spentUsd: 0.01 }],
  ['spend above the cap', { costCapUsd: 0.01, spentUsd: 0.5 }],
  ['a cap of zero', { costCapUsd: 0, spentUsd: 0 }],
  ['a negative cap', { costCapUsd: -1, spentUsd: 0 }],
  ['a cap that is not a number', { costCapUsd: Number.NaN, spentUsd: 0 }],
  ['a spend that is not a number', { costCapUsd: 1, spentUsd: Number.NaN }],
])) {
  test(`cost cap guardrail: ${name} skips the model and is unsure with cost_cap`, async () => {
    const { result, calls } = await judgeWithLimits(limits);
    assert.equal(calls, 0, 'the model must not be called');
    assert.equal(result.verdict, 'unsure');
    assert.equal(result.unsureReason, 'cost_cap');
    assert.equal(result.decidedBy, 'fallback');
    assert.equal(result.call, null);
  });
}

test('cost cap guardrail: spend below the cap still reaches the model', async () => {
  const { result, calls } = await judgeWithLimits({ costCapUsd: 1, spentUsd: 0.5 });
  assert.equal(calls, 1);
  assert.equal(result.verdict, 'pass');
});

test('cost cap guardrail: with no cap set the model is called', async () => {
  const { result, calls } = await judgeWithLimits({});
  assert.equal(calls, 1);
  assert.equal(result.verdict, 'pass');
});

/**
 * Run the real pipeline with the real judgeConstraint and a counting fake model.
 *
 * @param {{ capUsd: number, alreadySpentUsd?: number, tokensIn?: number }} options
 */
async function runPipeline({ capUsd, alreadySpentUsd = 0, tokensIn = 10_000 }) {
  const db = await createTestDb();
  const ids = await seedLab(db);
  await db.query('UPDATE labs SET cost_cap_usd = $2 WHERE id = $1', [ids.lab, capUsd]);
  const semantic = ids.constraints[1];
  for (const [index, text] of ['Use no recursion.', 'Use no global variables.'].entries()) {
    await db.query(
      `INSERT INTO constraints (lab_id, text, deduction, kind, position)
       VALUES ($1, $2, 5, 'semantic', $3)`,
      [ids.lab, text, index + 3],
    );
  }
  if (alreadySpentUsd > 0) {
    const { rows: earlier } = await db.query(
      `INSERT INTO submissions (lab_id, student_id, source_code)
       VALUES ($1, $2, 'int main() {}') RETURNING id`,
      [ids.lab, ids.student],
    );
    await db.query(
      `INSERT INTO model_calls (submission_id, constraint_id, provider, model, cost_usd)
       VALUES ($1, $2, 'google', 'gemini-2.5-flash', $3)`,
      [earlier[0].id, semantic, alreadySpentUsd],
    );
  }
  const { rows } = await db.query(
    `INSERT INTO submissions (lab_id, student_id, source_code)
     VALUES ($1, $2, $3) RETURNING id`,
    [ids.lab, ids.student, SOURCE],
  );
  const { rows: constraints } = await db.query(
    `SELECT id, text, kind, deduction FROM constraints WHERE lab_id = $1 ORDER BY position`,
    [ids.lab],
  );

  let calls = 0;
  const judge = createJudge({
    db,
    rules: {
      check() {
        return { verdict: 'pass', evidence: [], unsureReason: null, decidedBy: 'hard_rule' };
      },
    },
    apiKey: 'test-key',
    model: 'gemini-2.5-flash',
    sandbox: async () => ({
      verdict: 'AC',
      compile: 'ok',
      tests: [],
      killedByHost: false,
      containerName: 'sbx-test',
    }),
    modelJudge: (input) =>
      judgeConstraint({
        ...input,
        callModel: async () => {
          calls += 1;
          return reply(tokensIn, 1_000);
        },
      }),
  });

  const result = await judge({
    id: rows[0].id,
    labId: ids.lab,
    sourceCode: SOURCE,
    constraints: constraints.map((row) => ({
      id: row.id,
      text: row.text,
      kind: row.kind,
      deduction: row.deduction,
    })),
  });
  await db.close();
  return { result, calls };
}

test('cost cap guardrail: the cap reached mid-submission leaves the remaining pairs unsure', async () => {
  // One call costs 10_000 * 0.3/1e6 + 1_000 * 2.5/1e6 = 0.0055; the cap is 0.01.
  const { result, calls } = await runPipeline({ capUsd: 0.01 });

  const semantic = result.verdicts.slice(1);
  assert.equal(semantic.length, 3);
  assert.equal(calls, 2, 'the third semantic pair must not reach the model');
  assert.deepEqual(
    semantic.map((row) => row.verdict),
    ['pass', 'pass', 'unsure'],
  );
  assert.equal(semantic[2]?.unsureReason, 'cost_cap');
  assert.equal(semantic[2]?.decidedBy, 'fallback');
});

test('cost cap guardrail: a lab that already spent its cap makes no model call at all', async () => {
  const { result, calls } = await runPipeline({ capUsd: 0.25, alreadySpentUsd: 0.25 });

  assert.equal(calls, 0);
  assert.deepEqual(
    result.verdicts.slice(1).map((row) => [row.verdict, row.unsureReason]),
    [
      ['unsure', 'cost_cap'],
      ['unsure', 'cost_cap'],
      ['unsure', 'cost_cap'],
    ],
  );
});
