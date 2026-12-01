import test from 'node:test';
import assert from 'node:assert/strict';

import { judgeConstraint } from '../../src/model/judge.js';

// Guardrail 2 (evidence): every evidence line the model cites must be a real
// line of the code the model was shown. The model sees the code with comments
// blanked (line numbers unchanged), so a line that is only a comment is empty
// to it: citing that line is made up, and the pair becomes `unsure`
// (`evidence_mismatch`). A real code line after a comment is accepted and is
// reported with its original text and original line number. The model is
// faked, so no network.

const SOURCE = [
  '#include <algorithm>', // 1
  '// uses std::sort here', // 2  comment only
  'int main() {', // 3
  '  /* std::sort(a, a + n);', // 4  block comment
  '     still comment */', // 5  block comment
  '  sort(a, a + n); // forbidden', // 6  real code, trailing comment
  '  puts("// not a comment");', // 7  // inside a string literal is code
  '}', // 8
].join('\n');

const CONSTRAINT = { id: 2, text: 'Do not call `std::sort`.' };

/** @param {{ line: number, text: string }[]} evidence */
async function judgeWithEvidence(evidence) {
  const payload = { verdict: 'violation', evidence, reason: 'calls sort' };
  return judgeConstraint({
    submissionId: 1,
    statement: 'Sort the array.',
    constraint: CONSTRAINT,
    sourceCode: SOURCE,
    apiKey: 'test-key',
    model: 'fake-model',
    callModel: async () => ({
      text: JSON.stringify(payload),
      requestId: 'req-1',
      tokensIn: 10,
      tokensOut: 5,
      latencyMs: 1,
    }),
  });
}

/** @param {Awaited<ReturnType<typeof judgeWithEvidence>>} result */
function assertEvidenceUnsure(result) {
  assert.equal(result.verdict, 'unsure');
  assert.equal(result.unsureReason, 'evidence_mismatch');
  assert.deepEqual(result.evidence, []);
  assert.equal(result.decidedBy, 'fallback');
}

test('evidence guardrail: a real line after a comment is accepted with its original text and number', async () => {
  const result = await judgeWithEvidence([{ line: 6, text: 'sort(a, a + n);' }]);
  assert.equal(result.verdict, 'violation');
  assert.equal(result.unsureReason, null);
  assert.deepEqual(result.evidence, [{ line: 6, text: 'sort(a, a + n); // forbidden' }]);
});

test('evidence guardrail: a line that exists only inside a comment is unsure', async () => {
  assertEvidenceUnsure(await judgeWithEvidence([{ line: 2, text: '// uses std::sort here' }]));
  assertEvidenceUnsure(await judgeWithEvidence([{ line: 2, text: 'uses std::sort here' }]));
});

test('evidence guardrail: lines inside a block comment are unsure', async () => {
  assertEvidenceUnsure(await judgeWithEvidence([{ line: 4, text: '/* std::sort(a, a + n);' }]));
  assertEvidenceUnsure(await judgeWithEvidence([{ line: 5, text: 'still comment */' }]));
});

test('evidence guardrail: the right text on the wrong line number is unsure', async () => {
  assertEvidenceUnsure(await judgeWithEvidence([{ line: 3, text: 'sort(a, a + n);' }]));
  assertEvidenceUnsure(await judgeWithEvidence([{ line: 7, text: 'sort(a, a + n);' }]));
});

test('evidence guardrail: the wrong text on a real line is unsure', async () => {
  assertEvidenceUnsure(await judgeWithEvidence([{ line: 6, text: 'std::stable_sort(a, a + n);' }]));
});

test('evidence guardrail: a line number past the end of the file is unsure', async () => {
  assertEvidenceUnsure(await judgeWithEvidence([{ line: 99, text: 'sort(a, a + n);' }]));
});

test('evidence guardrail: a violation with no evidence is unsure', async () => {
  assertEvidenceUnsure(await judgeWithEvidence([]));
});

test('evidence guardrail: one bad line makes the whole verdict unsure', async () => {
  assertEvidenceUnsure(
    await judgeWithEvidence([
      { line: 6, text: 'sort(a, a + n);' },
      { line: 2, text: '// uses std::sort here' },
    ]),
  );
});

test('evidence guardrail: a // inside a string literal is code and is accepted', async () => {
  const result = await judgeWithEvidence([{ line: 7, text: 'puts("// not a comment");' }]);
  assert.equal(result.verdict, 'violation');
  assert.deepEqual(result.evidence, [{ line: 7, text: 'puts("// not a comment");' }]);
});
