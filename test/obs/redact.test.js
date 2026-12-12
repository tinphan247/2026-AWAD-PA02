import test from 'node:test';
import assert from 'node:assert/strict';

import { redactFields, redactString } from '../../src/obs/redact.js';

test('redactFields masks sensitive keys recursively while preserving operational IDs', () => {
  const input = {
    submissionId: 42,
    traceId: 'abc123',
    labId: 3,
    jobId: 9,
    attempt: 1,
    durationMs: 120,
    sourceCode: 'int main() { return 0; }',
    prompt: 'Check std::sort',
    apiKey: 'AIzaSyFakeKeyValue1234567890',
    token: 'sv1-token',
    cookie: 'leetkob_session=sv1-token',
    email: '23120372@student.hcmus.edu.vn',
    studentName: 'Nguyen Son Tung',
    nested: {
      authorization: 'Bearer secret-xyz',
      model: 'gemini-3.1-flash-lite',
    },
  };

  const out = redactFields(input);
  assert.equal(out.submissionId, 42);
  assert.equal(out.traceId, 'abc123');
  assert.equal(out.labId, 3);
  assert.equal(out.jobId, 9);
  assert.equal(out.attempt, 1);
  assert.equal(out.durationMs, 120);
  assert.equal(out.sourceCode, '[REDACTED]');
  assert.equal(out.prompt, '[REDACTED]');
  assert.equal(out.apiKey, '[REDACTED]');
  assert.equal(out.token, '[REDACTED]');
  assert.equal(out.cookie, '[REDACTED]');
  assert.equal(out.email, '[REDACTED]');
  assert.equal(out.studentName, '[REDACTED]');
  assert.equal(out.nested.authorization, '[REDACTED]');
  assert.equal(out.nested.model, 'gemini-3.1-flash-lite');
});

test('redactString scrubs inline secrets, emails, bearer tokens, and DB URLs', () => {
  const raw =
    'failed for 23120372@student.hcmus.edu.vn with Bearer my-secret-tok and AIzaSyD12345678901234567890 and postgres://user:superpass@db.neon.tech:5432/app';
  const cleaned = redactString(raw);
  assert.doesNotMatch(cleaned, /23120372@student\.hcmus\.edu\.vn/);
  assert.doesNotMatch(cleaned, /my-secret-tok/);
  assert.doesNotMatch(cleaned, /AIzaSyD12345678901234567890/);
  assert.doesNotMatch(cleaned, /superpass/);
  assert.match(cleaned, /postgres:\/\/user:\[REDACTED\]@db\.neon\.tech/);
});
