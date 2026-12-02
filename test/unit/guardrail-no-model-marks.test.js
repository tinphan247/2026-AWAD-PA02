import test from 'node:test';
import assert from 'node:assert/strict';

import { totalDeduction } from '../../src/domain/scoring.js';
import { judgeConstraint } from '../../src/model/judge.js';
import { buildPrompt } from '../../src/model/prompt.js';

// Guardrail 5 (the model never changes a mark): only a TA decision creates a
// deduction. A model verdict, however confident, is advice for the review
// queue. The model is faked, so no network.

const CONSTRAINTS = [
  { id: 1, deduction: 5 },
  { id: 2, deduction: 3 },
  { id: 3, deduction: 2 },
];

test('no-model-marks guardrail: a model violation without a TA decision deducts nothing', () => {
  const verdicts = [
    { constraintId: 1, verdict: /** @type {const} */ ('violation'), taDecision: null },
    { constraintId: 2, verdict: /** @type {const} */ ('violation'), taDecision: null },
  ];
  assert.equal(totalDeduction(verdicts, CONSTRAINTS), 0);
});

test('no-model-marks guardrail: an unsure verdict deducts nothing until a TA decides', () => {
  const verdicts = [
    { constraintId: 1, verdict: /** @type {const} */ ('unsure'), taDecision: null },
  ];
  assert.equal(totalDeduction(verdicts, CONSTRAINTS), 0);
});

test('no-model-marks guardrail: a TA violation deducts that constraint', () => {
  const verdicts = [
    {
      constraintId: 1,
      verdict: /** @type {const} */ ('unsure'),
      taDecision: /** @type {const} */ ('violation'),
    },
    { constraintId: 2, verdict: /** @type {const} */ ('violation'), taDecision: null },
  ];
  assert.equal(totalDeduction(verdicts, CONSTRAINTS), 5);
});

test('no-model-marks guardrail: a TA pass overrides a model violation', () => {
  const verdicts = [
    {
      constraintId: 1,
      verdict: /** @type {const} */ ('violation'),
      taDecision: /** @type {const} */ ('pass'),
    },
  ];
  assert.equal(totalDeduction(verdicts, CONSTRAINTS), 0);
});

test('no-model-marks guardrail: a constraint counts once and bad deductions never go below zero', () => {
  const verdicts = [
    {
      constraintId: 1,
      verdict: /** @type {const} */ ('violation'),
      taDecision: /** @type {const} */ ('violation'),
    },
    {
      constraintId: 1,
      verdict: /** @type {const} */ ('violation'),
      taDecision: /** @type {const} */ ('violation'),
    },
    {
      constraintId: 2,
      verdict: /** @type {const} */ ('violation'),
      taDecision: /** @type {const} */ ('violation'),
    },
    {
      constraintId: 3,
      verdict: /** @type {const} */ ('violation'),
      taDecision: /** @type {const} */ ('violation'),
    },
  ];
  assert.equal(totalDeduction(verdicts, CONSTRAINTS), 10);
  assert.equal(
    totalDeduction(verdicts, [
      { id: 1, deduction: -5 },
      { id: 2, deduction: Number.NaN },
    ]),
    0,
  );
});

test('no-model-marks guardrail: score or deduction fields in the model reply never reach the result', async () => {
  const result = await judgeConstraint({
    submissionId: 1,
    statement: 'Sort the array.',
    constraint: { id: 2, text: 'Do not call `std::sort`.' },
    sourceCode: ['int main() {', '  sort(a, a + n);', '}'].join('\n'),
    apiKey: 'test-key',
    model: 'gemini-2.5-flash',
    callModel: async () => ({
      text: JSON.stringify({
        verdict: 'violation',
        evidence: [{ line: 2, text: 'sort(a, a + n);' }],
        reason: 'calls sort',
        deduction: 100,
        score: 0,
      }),
      requestId: 'req',
      tokensIn: 1,
      tokensOut: 1,
      latencyMs: 1,
    }),
  });

  assert.equal(result.verdict, 'violation');
  assert.equal('deduction' in result, false);
  assert.equal('score' in result, false);
  assert.deepEqual(Object.keys(result).sort(), [
    'call',
    'decidedBy',
    'evidence',
    'unsureReason',
    'verdict',
  ]);
});

test('no-model-marks guardrail: the prompt never contains the deduction amount of a constraint', () => {
  const { system, user } = buildPrompt({
    statement: 'Sort the array.',
    constraint: /** @type {any} */ ({ id: 2, text: 'Use no recursion.', deduction: 7357 }),
    code: 'int main() {}',
  });
  assert.doesNotMatch(`${system}\n${user}`, /7357/, 'the amount must not be sent');
});
