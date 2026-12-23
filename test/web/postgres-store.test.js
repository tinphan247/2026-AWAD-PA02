import test from 'node:test';
import assert from 'node:assert/strict';

import { createServer } from 'node:http';

import { createApp } from '../../src/app.js';
import { createPostgresWebStore } from '../../src/web/postgres-store.js';
import { createJudge } from '../../src/judge/pipeline.js';
import { processNextJob } from '../../src/queue/worker.js';
import { createTestDb } from '../queue/helpers.js';

const SOURCE = [
  '#include <algorithm>',
  'int main() { int a[3] = {3, 1, 2}; std::sort(a, a + 3); }',
].join('\n');

/**
 * @param {ReturnType<typeof createApp>} app
 */
async function start(app) {
  const server = createServer(app.handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('no address');
  return {
    base: `http://127.0.0.1:${address.port}`,
    app,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve(undefined));
      }),
  };
}

/**
 * @param {string} base
 * @param {string} token
 * @returns {Promise<string>}
 */
async function login(base, token) {
  const res = await fetch(`${base}/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ token }).toString(),
    redirect: 'manual',
  });
  assert.equal(res.status, 303);
  const cookie = res.headers.get('set-cookie') ?? '';
  assert.match(cookie, /leetkob_session=/);
  return cookie.split(';')[0] ?? '';
}

test('the postgres store maps every demo token to a user', async () => {
  const db = await createTestDb();
  const store = await createPostgresWebStore({ db });
  for (const token of [
    'admin-token',
    'ta1-token',
    'ta2-token',
    'sv1-token',
    'sv2-token',
    'sv3-token',
    'sv4-token',
  ]) {
    const user = store.findUserByToken(token);
    assert.notEqual(user, null, token);
    assert.equal(user.token, token);
  }
  assert.equal(store.findUserByToken('nope'), null);
  await db.close();
});

test('a lab round-trips through the postgres store', async () => {
  const db = await createTestDb();
  const store = await createPostgresWebStore({ db });
  const ta = store.findUserByToken('ta1-token');
  assert.ok(ta);

  const lab = await store.createLab({
    classId: ta.classId,
    title: 'sort-merge',
    statement: 'Sort n integers.',
    tests: [{ name: '01', input: '3\n3 1 2\n', output: '1 2 3\n' }],
    constraints: [
      { text: 'Do not call `std::sort`.', deduction: 5 },
      { text: 'Sort with a merge sort you wrote yourself.', deduction: 3 },
    ],
    createdBy: ta.id,
    now: new Date(),
  });

  assert.equal(lab.title, 'sort-merge');
  assert.equal(lab.constraints.length, 2);
  assert.equal(lab.constraints[0].kind, 'ban_list');

  const found = await store.findLab(lab.id);
  assert.ok(found);
  assert.equal(found.constraints.length, 2);

  const listed = await store.listLabs(ta.classId);
  assert.equal(listed.length, 1);

  await db.close();
});

test('a TA-created lab retains its statement, test pairs and constraints after reload', async (t) => {
  const db = await createTestDb();
  t.after(() => db.close());
  const store = await createPostgresWebStore({ db });
  const now = new Date('2027-01-07T01:00:00Z');
  const srv = await start(createApp({ webStore: store, clock: { now: () => now } }));
  t.after(() => srv.close());
  const ta = await login(srv.base, 'ta1-token');
  const student = await login(srv.base, 'sv1-token');

  const form = new FormData();
  form.set('title', 'F2 rehearsal lab');
  form.set('statement', 'Read n integers and print them in non-decreasing order.');
  form.set('deadline', '2027-01-07T08:05');
  form.set('constraints', 'Do not call `std::sort`. | 3\nUse a stable sorting algorithm. | 4');
  const tests = [
    { name: '01', input: '3\n3 1 2\n', output: '1 2 3\n' },
    { name: '02', input: '2\n4 4\n', output: '4 4\n' },
  ];
  for (const { name, input, output } of tests) {
    form.append('tests', new Blob([input]), `${name}.in`);
    form.append('tests', new Blob([output]), `${name}.out`);
  }
  const created = await fetch(`${srv.base}/ta/labs`, {
    method: 'POST',
    headers: { cookie: ta },
    body: form,
    redirect: 'manual',
  });
  assert.equal(created.status, 303);
  const review = created.headers.get('location') ?? '';
  assert.match(review, /^\/ta\/labs\/\d+\/review$/);
  const id = Number(review.split('/')[3]);

  for (const action of ['open', 'reload']) {
    const taPage = await fetch(srv.base + review, { headers: { cookie: ta } });
    assert.equal(taPage.status, 200, action);
    const taHtml = await taPage.text();
    assert.match(taHtml, /<h1>F2 rehearsal lab<\/h1>/, action);
    assert.match(taHtml, /Bộ test<\/div><div class="kpi-value">2<\/div>/, action);

    const page = await fetch(`${srv.base}/student/labs/${id}`, { headers: { cookie: student } });
    assert.equal(page.status, 200, action);
    const html = await page.text();
    assert.match(html, /Read n integers and print them in non-decreasing order\./, action);
    assert.match(html, /Do not call `std::sort`\.<\/td>\s*<td><strong>trừ 3<\/strong>/, action);
    assert.match(
      html,
      /Use a stable sorting algorithm\.<\/td>\s*<td><strong>trừ 4<\/strong>/,
      action,
    );
  }

  /** @type {import('../../src/domain/labs.js').Lab | null} */
  const saved = await store.findLab(id);
  const owner = store.findUserByToken('ta1-token');
  assert.ok(saved && owner);
  assert.equal(saved.classId, owner.classId);
  assert.equal(saved.createdBy, owner.id);
  assert.equal(saved.deadlineAt, '2027-01-07T01:05:00.000Z');
  assert.deepEqual(saved.tests, tests);
  assert.deepEqual(
    saved.constraints.map(({ text, deduction, kind }) => ({ text, deduction, kind })),
    [
      { text: 'Do not call `std::sort`.', deduction: 3, kind: 'ban_list' },
      { text: 'Use a stable sorting algorithm.', deduction: 4, kind: 'semantic' },
    ],
  );
});

test('createSubmission flips is_counted and enqueues a job', async () => {
  const db = await createTestDb();
  const store = await createPostgresWebStore({ db });
  const ta = store.findUserByToken('ta1-token');
  const student = store.findUserByToken('sv1-token');
  assert.ok(ta && student);

  const lab = await store.createLab({
    classId: ta.classId,
    title: 'sort-merge',
    statement: 'Sort n integers.',
    tests: [],
    constraints: [{ text: 'Sort with a merge sort you wrote yourself.', deduction: 3 }],
    createdBy: ta.id,
    now: new Date(),
  });

  const first = await store.createSubmission({
    labId: lab.id,
    studentId: student.id,
    sourceCode: SOURCE,
  });
  assert.equal(first.counted, true);

  const second = await store.createSubmission({
    labId: lab.id,
    studentId: student.id,
    sourceCode: SOURCE,
  });
  assert.equal(second.counted, true);

  const all = await store.listSubmissions({ labId: lab.id, studentId: student.id });
  assert.equal(all.length, 2);
  assert.equal(
    all.find((/** @type {any} */ submission) => submission.id === first.id)?.counted,
    false,
  );
  assert.equal(
    all.find((/** @type {any} */ submission) => submission.id === second.id)?.counted,
    true,
  );

  const { rows } = await db.query('SELECT count(*)::int AS n FROM jobs');
  assert.equal(rows[0].n, 2);

  await db.close();
});

test('Postgres history returns only this student’s summaries, newest first and without source', async (t) => {
  const db = await createTestDb();
  t.after(() => db.close());
  const store = await createPostgresWebStore({ db });
  const ta = store.findUserByToken('ta1-token');
  const student = store.findUserByToken('sv1-token');
  const other = store.findUserByToken('sv2-token');
  const lab = await store.createLab({
    classId: ta.classId,
    title: 'History',
    statement: 'History test',
    tests: [],
    constraints: [{ text: 'Use recursion.', deduction: 3 }],
    createdBy: ta.id,
    now: new Date(),
  });
  const input = { labId: lab.id, studentId: student.id, sourceCode: '// Tiếng Việt' };
  const first = await store.createSubmission(input);
  await db.query('UPDATE submissions SET test_results_json = $1 WHERE id = $2', [
    JSON.stringify([
      { name: '01', verdict: 'AC' },
      { name: '02', verdict: 'WA' },
    ]),
    first.id,
  ]);
  const last = await store.createSubmission({ ...input, sourceCode: SOURCE });
  await store.createSubmission({ ...input, studentId: other.id });

  const history = await store.listStudentHistory(lab.id, student.id);
  assert.deepEqual(history, [
    {
      id: last.id,
      submittedAt: last.submittedAt,
      counted: true,
      status: 'queued',
      sourceBytes: Buffer.byteLength(SOURCE),
      testCount: 0,
      passed: 0,
    },
    {
      id: first.id,
      submittedAt: first.submittedAt,
      counted: false,
      status: 'queued',
      sourceBytes: Buffer.byteLength(input.sourceCode),
      testCount: 2,
      passed: 1,
    },
  ]);
});

test('addVerdict upserts rather than duplicating', async () => {
  const db = await createTestDb();
  const store = await createPostgresWebStore({ db });
  const ta = store.findUserByToken('ta1-token');
  const student = store.findUserByToken('sv1-token');
  assert.ok(ta && student);

  const lab = await store.createLab({
    classId: ta.classId,
    title: 'sort-merge',
    statement: 'Sort n integers.',
    tests: [],
    constraints: [{ text: 'Sort with a merge sort you wrote yourself.', deduction: 3 }],
    createdBy: ta.id,
    now: new Date(),
  });
  const submission = await store.createSubmission({
    labId: lab.id,
    studentId: student.id,
    sourceCode: SOURCE,
  });

  await store.addVerdict({
    submissionId: submission.id,
    constraintId: lab.constraints[0].id,
    verdict: 'unsure',
    evidence: [],
    decidedBy: 'model',
    unsureReason: 'model_unsure',
  });
  await store.addVerdict({
    submissionId: submission.id,
    constraintId: lab.constraints[0].id,
    verdict: 'pass',
    evidence: [],
    decidedBy: 'model',
    unsureReason: null,
  });

  const verdicts = await store.listVerdictsForSubmission(submission.id);
  assert.equal(verdicts.length, 1);
  assert.equal(verdicts[0].verdict, 'pass');

  await db.close();
});

test('decideVerdict stores the TA decision and replaces the evidence on violation', async () => {
  const db = await createTestDb();
  const store = await createPostgresWebStore({ db });
  const ta = store.findUserByToken('ta1-token');
  const student = store.findUserByToken('sv1-token');
  assert.ok(ta && student);

  const lab = await store.createLab({
    classId: ta.classId,
    title: 'sort-merge',
    statement: 'Sort n integers.',
    tests: [],
    constraints: [{ text: 'Sort with a merge sort you wrote yourself.', deduction: 3 }],
    createdBy: ta.id,
    now: new Date(),
  });
  const submission = await store.createSubmission({
    labId: lab.id,
    studentId: student.id,
    sourceCode: SOURCE,
  });
  const verdict = await store.addVerdict({
    submissionId: submission.id,
    constraintId: lab.constraints[0].id,
    verdict: 'unsure',
    evidence: [{ line: 2, text: 'old' }],
    decidedBy: 'model',
    unsureReason: 'model_unsure',
  });

  const decided = await store.decideVerdict(verdict.id, 'violation', [
    { line: 2, text: 'std::sort(a);' },
  ]);
  assert.ok(decided);
  assert.equal(decided.taDecision, 'violation');
  assert.deepEqual(decided.evidence, [{ line: 2, text: 'std::sort(a);' }]);

  const passVerdict = await store.addVerdict({
    submissionId: submission.id,
    constraintId: lab.constraints[0].id,
    verdict: 'pass',
    evidence: [{ line: 2, text: 'kept' }],
    decidedBy: 'model',
    unsureReason: null,
  });
  const decidedPass = await store.decideVerdict(passVerdict.id, 'pass', []);
  assert.ok(decidedPass);
  assert.deepEqual(decidedPass.evidence, [{ line: 2, text: 'kept' }]);

  await db.close();
});

test('model calls round-trip through the postgres store', async () => {
  const db = await createTestDb();
  const store = await createPostgresWebStore({ db });
  const ta = store.findUserByToken('ta1-token');
  const student = store.findUserByToken('sv1-token');
  assert.ok(ta && student);

  const lab = await store.createLab({
    classId: ta.classId,
    title: 'sort-merge',
    statement: 'Sort n integers.',
    tests: [],
    constraints: [{ text: 'Do not call `std::sort`.', deduction: 5 }],
    createdBy: ta.id,
    now: new Date(),
  });
  const submission = await store.createSubmission({
    labId: lab.id,
    studentId: student.id,
    sourceCode: SOURCE,
  });

  await store.addModelCall({
    id: 0,
    submissionId: submission.id,
    constraintId: lab.constraints[0].id,
    model: 'gemini-2.5-flash',
    requestId: 'req-1',
    tokensIn: 10,
    tokensOut: 2,
    latencyMs: 5,
    costUsd: 0.0001,
    at: new Date().toISOString(),
  });

  const calls = await store.listModelCalls(lab.id);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].requestId, 'req-1');

  await db.close();
});

test('a submitted lab is judged by the worker through the postgres store', async () => {
  const db = await createTestDb();
  const store = await createPostgresWebStore({ db });
  const ta = store.findUserByToken('ta1-token');
  const student = store.findUserByToken('sv1-token');
  assert.ok(ta && student);

  const lab = await store.createLab({
    classId: ta.classId,
    title: 'sort-merge',
    statement: 'Sort n integers.',
    tests: [{ name: '01', input: '3\n3 1 2\n', output: '1 2 3\n' }],
    constraints: [
      { text: 'Do not call `std::sort`.', deduction: 5 },
      { text: 'Sort with a merge sort you wrote yourself.', deduction: 3 },
    ],
    createdBy: ta.id,
    now: new Date(),
  });

  const { base, close } = await start(createApp({ webStore: store }));
  const cookie = await login(base, 'sv1-token');

  const submit = await fetch(`${base}/student/labs/${lab.id}/submit`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ sourceCode: SOURCE }).toString(),
    redirect: 'manual',
  });
  assert.equal(submit.status, 303);
  const submissionUrl = submit.headers.get('location') ?? '';
  const submissionId = Number(submissionUrl.split('/').pop());
  const readStatus = async () => {
    const res = await fetch(base + submissionUrl + '/status', { headers: { cookie } });
    assert.equal(res.status, 200);
    return res.json();
  };
  assert.deepEqual(await readStatus(), {
    id: submissionId,
    status: 'queued',
    judgeVerdict: null,
    tests: [],
    counted: true,
    publishedAt: null,
  });

  const judge = createJudge({
    db,
    rules: {
      check() {
        return {
          verdict: 'violation',
          evidence: [
            { line: 2, text: 'int main() { int a[3] = {3, 1, 2}; std::sort(a, a + 3); }' },
          ],
          unsureReason: null,
          decidedBy: 'hard_rule',
        };
      },
    },
    apiKey: 'test-key',
    model: 'gemini-2.5-flash',
    sandbox: async () => ({
      verdict: 'WA',
      compile: 'ok',
      tests: [{ name: '01', verdict: 'WA', timeMs: 3 }],
      killedByHost: false,
      containerName: 'sbx-test',
    }),
    modelJudge: async () => ({
      verdict: 'unsure',
      evidence: [],
      decidedBy: 'model',
      unsureReason: 'model_unsure',
      call: null,
    }),
  });

  assert.equal(await processNextJob({ db, workerId: 'w1', judge }), 'done');
  assert.equal((await store.findSubmission(submissionId)).judgeVerdict, 'WA');
  assert.deepEqual(await readStatus(), {
    id: submissionId,
    status: 'judged',
    judgeVerdict: 'WA',
    tests: [{ name: '01', verdict: 'WA' }],
    counted: true,
    publishedAt: null,
  });
  assert.equal((await store.listSubmissions({ labId: lab.id }))[0].judgeVerdict, 'WA');

  const page = await fetch(`${base}/student/submissions/${submissionId}`, { headers: { cookie } });
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /judged/);
  assert.match(html, /WA/);
  await store.publishLab(lab.id, new Date().toISOString());
  const published = await fetch(base + submissionUrl, { headers: { cookie } });
  assert.match(await published.text(), /Điểm constraint: <strong>0 \/ 10<\/strong>/);
  assert.deepEqual(await store.listVerdictsForLab(lab.id), []);

  await close();
  await db.close();
});

test('C2 walkthrough: two students, queued jobs, Publish, separate appeals and a foreign submission', async (t) => {
  const db = await createTestDb();
  t.after(() => db.close());
  const store = await createPostgresWebStore({ db });
  let time = Date.parse('2026-12-12T08:00Z');
  const srv = await start(createApp({ webStore: store, clock: { now: () => new Date(time) } }));
  t.after(() => srv.close());
  const { base } = srv;
  const ta = await login(base, 'ta1-token');
  const first = await login(base, 'sv1-token');
  const second = await login(base, 'sv2-token');
  /** @param {string} path @param {string} cookie @param {Record<string,string>|FormData} fields @param {number} [status] */
  async function form(path, cookie, fields, status = 303) {
    const response = await fetch(base + path, {
      method: 'POST',
      headers: { cookie, accept: 'text/html' },
      redirect: 'manual',
      body: fields instanceof FormData ? fields : new URLSearchParams(fields),
    });
    assert.equal(response.status, status, path);
    return response.headers.get('location') ?? (await response.text());
  }
  /** @param {string} path @param {string} cookie */
  async function read(path, cookie) {
    const response = await fetch(base + path, { headers: { cookie } });
    assert.equal(response.status, 200);
    return response.text();
  }
  const labForm = new FormData();
  labForm.set('title', 'C2');
  labForm.set('statement', 'Sort the numbers.');
  labForm.set('constraints', 'Do not call `std::sort`. | 3\nUse a stable algorithm. | 4');
  labForm.set('deadline', '2026-12-12T08:03:00Z');
  labForm.append('tests', new Blob(['2 1']), '01.in');
  labForm.append('tests', new Blob(['1 2']), '01.out');
  const review = await form('/ta/labs', ta, labForm);
  const labId = Number(review.split('/')[3]);
  const submit = '/student/labs/' + labId + '/submit';
  const good = await form(submit, first, { sourceCode: 'example A' });
  const bad = await form(submit, second, { sourceCode: 'example B' });
  for (const [path, cookie] of [
    [good, first],
    [bad, second],
  ]) {
    assert.ok(path && cookie);
    assert.match(await read(path + '/status', cookie), /"status":"queued"/);
    assert.equal(
      await processNextJob({
        db,
        workerId: 'c2',
        judge: async (submission) => ({
          judgeVerdict: 'AC',
          testResults: [{ name: '01', verdict: 'AC' }],
          verdicts: submission.constraints.map((c, i) => ({
            constraintId: c.id,
            verdict: path === good ? 'pass' : 'violation',
            decidedBy: i === 0 ? 'hard_rule' : 'model',
            unsureReason: null,
            evidence: [],
          })),
        }),
      }),
      'done',
    );
    assert.match(await read(path + '/status', cookie), /"judgeVerdict":"AC"/);
  }
  const id = Number(bad.split('/').pop());
  const [a, b] = await store.listVerdictsForSubmission(id);
  assert.ok(a && b);
  const appeal = bad + '/appeals';
  const body = { constraintId: String(a.constraintId), explanation: 'I wrote this myself.' };
  assert.match(await form(appeal, second, body, 409), /lab-not-published/);
  assert.deepEqual(await store.listAppeals(id), []);
  for (const v of await store.listVerdictsForLab(labId)) {
    await form(
      '/ta/verdicts/' + v.id,
      ta,
      v.submissionId === id
        ? { decision: 'violation', evidence: '1|example B', reason: 'Line 1 violates this rule.' }
        : { decision: 'pass' },
    );
  }
  const unpublished = await read(bad, second);
  assert.match(unpublished, /Chờ công bố/);
  assert.doesNotMatch(unpublished, /class="evidence-item"|Line 1 violates this rule\./);

  time += 4 * 60000;
  await form('/ta/labs/' + labId + '/publish', ta, {});
  const publishedGood = await read(good, first);
  assert.match(publishedGood, /Điểm constraint: <strong>10 \/ 10<\/strong>/);
  assert.doesNotMatch(publishedGood, /Line 1 violates this rule\./);
  const publishedBad = await read(bad, second);
  assert.match(publishedBad, /Điểm constraint: <strong>3 \/ 10<\/strong>/);
  assert.match(publishedBad, /class="evidence-line">dòng 1:<\/span> <code>example B<\/code>/);
  assert.match(publishedBad, /Line 1 violates this rule\./);

  const foreign = await fetch(base + bad, { headers: { cookie: first } });
  assert.equal(foreign.status, 403);
  assert.doesNotMatch(await foreign.text(), /class="evidence-item"|Line 1 violates this rule\./);

  const reviewer = store.findUserByToken('ta1-token');
  assert.ok(reviewer);
  for (const [v, decision, label, score] of /** @type {const} */ ([
    [a, 'rejected', 'Đã bác', 3],
    [b, 'accepted', 'Đã chấp nhận', 7],
  ])) {
    assert.equal(
      await form(appeal, second, { ...body, constraintId: String(v.constraintId) }),
      bad,
    );
    const current = (await store.listAppeals(id)).at(-1);
    assert.ok(current);
    assert.equal(current.constraintId, v.constraintId);
    assert.deepEqual(current.events, []);
    const pending = await read(bad, second);
    assert.match(pending, /Chờ phản hồi/);
    assert.match(pending, /Điểm constraint: <strong>3 \/ 10<\/strong>/);

    time += 60_000;
    const reason = 'Review was ' + decision;
    await form('/ta/appeals/' + current.id + '/decision', ta, { decision, reason });
    const saved = await store.findAppeal(current.id);
    assert.deepEqual(saved?.events, [
      {
        action: decision,
        actorId: reviewer.id,
        reason,
        decidedAt: new Date(time).toISOString(),
        before: 3,
        after: score,
      },
    ]);
    const decided = await read(bad, second);
    assert.ok(decided.includes(`<strong>${label}</strong>`));
    assert.ok(decided.includes(reason));
    assert.ok(decided.includes(`Điểm constraint: <strong>${score} / 10</strong>`));
  }
  const decidedAppeals = await store.listAppeals(id);
  assert.equal(decidedAppeals.length, 2);
  assert.match(await form(appeal, first, body, 403), /forbidden/);
  assert.deepEqual(await store.listAppeals(id), decidedAppeals);
  const reloaded = await read('/student/labs/' + labId, second);
  assert.match(reloaded, /Điểm constraint: <strong>7 \/ 10<\/strong>/);
  assert.match(reloaded, /Review was rejected/);
  assert.match(reloaded, /Review was accepted/);
});
