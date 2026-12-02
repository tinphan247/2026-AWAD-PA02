import test from 'node:test';
import assert from 'node:assert/strict';

import { judgeConstraint, parseModelJson } from '../../src/model/judge.js';

// Guardrail 1 (schema): a model reply is accepted only when it is exactly one
// JSON object that passes validateVerdictOutput(). Everything else becomes
// `unsure` with reason `schema_invalid`. The model is faked, so no network.

const SOURCE = [
  '#include <algorithm>',
  'using namespace std;',
  'int main() {',
  '  sort(a, a + n);',
  '}',
].join('\n');
const CONSTRAINT = { id: 2, text: 'Do not call `std::sort`.' };

const VIOLATION = {
  verdict: 'violation',
  evidence: [{ line: 4, text: 'sort(a, a + n);' }],
  reason: 'calls sort',
};

/** @param {string} text */
async function judgeWithReply(text) {
  return judgeConstraint({
    submissionId: 1,
    statement: 'Sort the array.',
    constraint: CONSTRAINT,
    sourceCode: SOURCE,
    apiKey: 'test-key',
    model: 'fake-model',
    callModel: async () => ({ text, requestId: 'req-1', tokensIn: 10, tokensOut: 5, latencyMs: 1 }),
  });
}

/** @param {Awaited<ReturnType<typeof judgeWithReply>>} result */
function assertSchemaUnsure(result) {
  assert.equal(result.verdict, 'unsure');
  assert.equal(result.unsureReason, 'schema_invalid');
  assert.deepEqual(result.evidence, []);
  assert.equal(result.decidedBy, 'fallback');
}

test('schema guardrail: a markdown code fence around valid JSON is unsure, not accepted', async () => {
  assertSchemaUnsure(await judgeWithReply('```json\n' + JSON.stringify(VIOLATION) + '\n```'));
  assertSchemaUnsure(await judgeWithReply('```\n' + JSON.stringify(VIOLATION) + '\n```'));
});

test('schema guardrail: prose before the JSON is unsure', async () => {
  assertSchemaUnsure(
    await judgeWithReply('Sure, here is my verdict: ' + JSON.stringify(VIOLATION)),
  );
});

test('schema guardrail: prose after the JSON is unsure', async () => {
  assertSchemaUnsure(await judgeWithReply(JSON.stringify(VIOLATION) + '\nHope that helps.'));
});

test('schema guardrail: an unknown verdict value is unsure', async () => {
  assertSchemaUnsure(await judgeWithReply(JSON.stringify({ ...VIOLATION, verdict: 'maybe' })));
  assertSchemaUnsure(await judgeWithReply(JSON.stringify({ ...VIOLATION, verdict: 'VIOLATION' })));
});

test('schema guardrail: a missing verdict or missing evidence is unsure', async () => {
  assertSchemaUnsure(await judgeWithReply(JSON.stringify({ evidence: [], reason: 'x' })));
  assertSchemaUnsure(await judgeWithReply(JSON.stringify({ verdict: 'pass', reason: 'x' })));
});

test('schema guardrail: several verdicts in one reply (duplicate constraint) are unsure', async () => {
  assertSchemaUnsure(await judgeWithReply(JSON.stringify([VIOLATION, VIOLATION])));
  assertSchemaUnsure(await judgeWithReply(JSON.stringify(VIOLATION) + JSON.stringify(VIOLATION)));
});

test('schema guardrail: a malformed evidence entry is unsure', async () => {
  assertSchemaUnsure(
    await judgeWithReply(
      JSON.stringify({ ...VIOLATION, evidence: [{ line: '4', text: 'sort(a, a + n);' }] }),
    ),
  );
  assertSchemaUnsure(
    await judgeWithReply(
      JSON.stringify({ ...VIOLATION, evidence: [{ line: 0, text: 'sort(a, a + n);' }] }),
    ),
  );
});

test('schema guardrail: bare JSON with surrounding whitespace is still accepted', async () => {
  const result = await judgeWithReply('\n  ' + JSON.stringify(VIOLATION) + '\n');
  assert.equal(result.verdict, 'violation');
  assert.equal(result.unsureReason, null);
});

test('schema guardrail: parseModelJson no longer strips a markdown fence', () => {
  assert.throws(() => parseModelJson('```json\n{"verdict":"pass","evidence":[],"reason":""}\n```'));
  assert.deepEqual(parseModelJson(' {"verdict":"pass","evidence":[],"reason":""} \n'), {
    verdict: 'pass',
    evidence: [],
    reason: '',
  });
});
