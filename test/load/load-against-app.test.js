import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { createApp } from '../../src/app.js';
import { LOAD_STUDENT_COUNT } from '../../src/web/store.js';
import { createFreshLab, readLabFixture } from '../../load/lab.js';
import { parseAccounts, runLoad } from '../../load/lib.js';

const FIXTURE = join(import.meta.dirname, '..', '..', 'load', 'fixtures', 'merge-sort');

describe('load runner against the real web routes (in-memory app)', () => {
  /** @type {string} */
  let base = '';
  /** @type {import('node:http').Server} */
  let server;

  before(async () => {
    server = createServer(createApp().handler);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('no address');
    base = `http://127.0.0.1:${address.port}`;
  });

  after(
    () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve(undefined));
      }),
  );

  it('creates a fresh lab from the fixture through the TA form', async () => {
    const fixture = await readLabFixture(FIXTURE, 'Load run test');
    assert.deepEqual(
      fixture.tests.map((t) => t.name),
      ['01.in', '01.out', '02.in', '02.out', '03.in', '03.out', '04.in', '04.out'],
    );

    const labId = await createFreshLab({
      baseUrl: base,
      taToken: 'ta1-token',
      fixture,
      deadline: new Date(Date.now() + 60 * 60_000),
    });

    const page = await fetch(`${base}/student/labs/${labId}`, {
      headers: { cookie: 'leetkob_session=sv1-token' },
    });
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /Load run test/);
    assert.match(html, /Chưa có bài nộp nào/, 'the new lab starts empty');
  });

  it('runs all 80 load-class students through a lab created by the load TA', async () => {
    const fixture = await readLabFixture(FIXTURE, 'Load run 80');
    const labId = await createFreshLab({
      baseUrl: base,
      taToken: 'load-ta-token',
      fixture,
      deadline: new Date(Date.now() + 60 * 60_000),
    });
    const accounts = Array.from({ length: LOAD_STUDENT_COUNT }, (_, i) => {
      const n = String(i + 1).padStart(2, '0');
      return { name: `load${n}`, token: `load${n}-token` };
    });

    const report = await runLoad({
      baseUrl: base,
      labId,
      accounts,
      sourceCode: 'int main() { return 0; }\n',
      spreadMs: 500,
      pollMs: 200,
      deadlineMs: 2_000,
    });

    assert.equal(report.accounts, 80);
    assert.equal(report.accepted, 80);
    assert.equal(report.lost, 0);
    assert.deepEqual(report.labNotFresh, []);
    assert.deepEqual(report.duplicates.accountsWithSeveralSubmissions, []);
    assert.equal(report.requests.http5xx, 0);
    assert.equal(new Set(report.perAccount.map((r) => r.submissionId)).size, 80);
  });

  it('keeps the load class apart from class 1 used for the C2 walkthrough', async () => {
    const fixture = await readLabFixture(FIXTURE, 'Class 1 lab');
    const classOneLab = await createFreshLab({
      baseUrl: base,
      taToken: 'ta1-token',
      fixture,
      deadline: new Date(Date.now() + 60 * 60_000),
    });
    const asLoadStudent = await fetch(`${base}/student/labs/${classOneLab}/submit`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        cookie: 'leetkob_session=load01-token',
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ sourceCode: 'int main(){}' }).toString(),
    });
    assert.equal(asLoadStudent.status, 403);

    const loadTaHome = await fetch(`${base}/ta`, {
      headers: { cookie: 'leetkob_session=load-ta-token' },
    });
    assert.equal(loadTaHome.status, 200);
    assert.doesNotMatch(await loadTaHome.text(), /Class 1 lab/);
  });

  it('refuses to create a lab with a student token and names only the HTTP status', async () => {
    const fixture = await readLabFixture(FIXTURE, 'Not allowed');
    await assert.rejects(
      createFreshLab({
        baseUrl: base,
        taToken: 'sv1-token',
        fixture,
        deadline: new Date(Date.now() + 60 * 60_000),
      }),
      /HTTP 403/,
    );
  });

  it('submits once per account into a fresh lab with no loss and no duplicate', async () => {
    const fixture = await readLabFixture(FIXTURE, 'Load run e2e');
    const labId = await createFreshLab({
      baseUrl: base,
      taToken: 'ta1-token',
      fixture,
      deadline: new Date(Date.now() + 60 * 60_000),
    });

    const report = await runLoad({
      baseUrl: base,
      labId,
      accounts: parseAccounts('sv1,sv1-token;sv2,sv2-token;sv3,sv3-token'),
      sourceCode: 'int main() { return 0; }\n',
      spreadMs: 200,
      pollMs: 100,
      // No worker runs in this test: the submissions stay queued.
      deadlineMs: 1_500,
    });

    assert.equal(report.accounts, 3);
    assert.equal(report.accepted, 3);
    assert.equal(report.lost, 0);
    assert.deepEqual(report.labNotFresh, []);
    assert.deepEqual(report.historyUnchecked, []);
    assert.deepEqual(report.duplicates, {
      accountsWithSeveralSubmissions: [],
      idsSharedAcrossAccounts: [],
    });
    assert.equal(report.requests.http5xx, 0);
    for (const r of report.perAccount) {
      assert.deepEqual(r.historyIds, [r.submissionId], `${r.account} has exactly its own ID`);
      assert.ok(['pending', 'judged', 'error'].includes(r.outcome));
    }
  });
});
