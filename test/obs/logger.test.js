import test from 'node:test';
import assert from 'node:assert/strict';

import { createLogger, runWithLogContext } from '../../src/obs/logger.js';

test('logger emits NDJSON with AsyncLocalStorage context and redacted fields', async () => {
  /** @type {string[]} */
  const lines = [];
  /** @type {any[]} */
  const persisted = [];

  const logger = createLogger({
    service: 'worker',
    buildSha: 'deadbee',
    stream: {
      write(chunk) {
        lines.push(String(chunk));
        return true;
      },
    },
    store: {
      async appendOpsLog(entry) {
        persisted.push(entry);
      },
    },
    now: () => new Date('2026-12-12T10:00:00.000Z'),
  });

  await runWithLogContext(
    { traceId: 'trace-001', submissionId: 55, labId: 2, jobId: 12, attempt: 1 },
    async () => {
      logger.info('job.claimed', {
        workerId: 'worker-1',
        sourceCode: 'secret source',
        apiKey: 'AIzaSyFakeKeyValue1234567890',
      });
    },
  );
  await logger.flush();

  assert.equal(lines.length, 1);
  const parsed = JSON.parse(lines[0] ?? '{}');
  assert.equal(parsed.ts, '2026-12-12T10:00:00.000Z');
  assert.equal(parsed.level, 'info');
  assert.equal(parsed.service, 'worker');
  assert.equal(parsed.buildSha, 'deadbee');
  assert.equal(parsed.event, 'job.claimed');
  assert.equal(parsed.traceId, 'trace-001');
  assert.equal(parsed.submissionId, 55);
  assert.equal(parsed.labId, 2);
  assert.equal(parsed.jobId, 12);
  assert.equal(parsed.attempt, 1);
  assert.equal(parsed.workerId, 'worker-1');
  assert.equal(parsed.sourceCode, '[REDACTED]');
  assert.equal(parsed.apiKey, '[REDACTED]');

  assert.equal(persisted.length, 1);
  assert.equal(persisted[0].fields.sourceCode, '[REDACTED]');
  assert.equal(persisted[0].fields.apiKey, '[REDACTED]');
});

test('logger never throws when store persistence fails', async () => {
  const logger = createLogger({
    service: 'web',
    stream: { write: () => true },
    store: {
      async appendOpsLog() {
        throw new Error('db down');
      },
    },
  });

  logger.error('http.error_5xx', { status: 500 });
  await logger.flush();
});
