import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { createApp } from '../../src/app.js';

/** @param {Date} initial */
function controllableClock(initial) {
  let current = new Date(initial.getTime());
  return {
    now: () => new Date(current.getTime()),
    /** @param {number} ms */
    advanceBy(ms) {
      current = new Date(current.getTime() + ms);
    },
  };
}

/** @param {ReturnType<typeof createApp>} app */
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
  return cookie.split(';')[0] ?? '';
}

/**
 * @param {Record<string, string>} fields
 * @param {{ name: string, filename: string, content: string }[]} files
 */
function multipart(fields, files) {
  const boundary = `----leetkob${Math.random().toString(16).slice(2)}`;
  const chunks = [];
  for (const [name, value] of Object.entries(fields)) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }
  for (const file of files) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; filename="${file.filename}"\r\nContent-Type: text/plain\r\n\r\n`,
      ),
    );
    chunks.push(Buffer.from(file.content));
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return { body: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}` };
}

/**
 * @param {string} base
 * @param {string} taCookie
 * @param {string} deadline
 */
async function createLabWithDeadline(base, taCookie, deadline) {
  const payload = multipart(
    {
      title: 'Human gate lab',
      statement: 'Sort array.',
      constraints: 'Do not call `std::sort`. | 5\nUse O(n) space. | 3',
      deadline,
    },
    [
      { name: 'tests', filename: '01.in', content: '1\n' },
      { name: 'tests', filename: '01.out', content: '1\n' },
    ],
  );
  const res = await fetch(`${base}/ta/labs`, {
    method: 'POST',
    headers: { cookie: taCookie, 'content-type': payload.contentType },
    body: payload.body,
    redirect: 'manual',
  });
  assert.equal(res.status, 303);
  const match = /\/ta\/labs\/(\d+)\/review/.exec(res.headers.get('location') ?? '');
  assert.ok(match);
  return Number(match[1]);
}

/**
 * @param {string} base
 * @param {string} studentCookie
 * @param {number} labId
 * @param {string} sourceCode
 */
async function submitSolution(base, studentCookie, labId, sourceCode) {
  const res = await fetch(`${base}/student/labs/${labId}/submit`, {
    method: 'POST',
    headers: { cookie: studentCookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ sourceCode }).toString(),
    redirect: 'manual',
  });
  return res;
}

test('human gate: datetime-local without timezone is stored as Vietnam time (+07:00) and blocks late submissions', async () => {
  // 18:00 VN = 11:00Z; deadline 18:05 VN = 11:05Z
  const clock = controllableClock(new Date('2026-12-01T11:00:00Z'));
  const app = createApp({ clock });
  const srv = await start(app);

  try {
    const ta1 = await login(srv.base, 'ta1-token');
    const sv1 = await login(srv.base, 'sv1-token');
    const labId = await createLabWithDeadline(srv.base, ta1, '2026-12-01T18:05');

    const lab = await app.testing.webStore.findLab(labId);
    assert.equal(lab?.deadlineAt, '2026-12-01T11:05:00.000Z');

    // Before 18:05 VN -> accepted
    const onTime = await submitSolution(srv.base, sv1, labId, 'int main() { return 0; }');
    assert.equal(onTime.status, 303);

    // Advance 6 minutes -> 18:06 VN (past deadline) -> rejected 403
    clock.advanceBy(6 * 60 * 1000);
    const late = await submitSolution(srv.base, sv1, labId, 'int main() { return 1; }');
    assert.equal(late.status, 403);
  } finally {
    await srv.close();
  }
});

test('status follows the owner through retry and CE without publishing review information', async (t) => {
  const app = createApp();
  const srv = await start(app);
  t.after(() => srv.close());
  const ta = await login(srv.base, 'ta1-token');
  const sv = await login(srv.base, 'sv1-token');
  const other = await login(srv.base, 'sv2-token');
  const id = await createLabWithDeadline(srv.base, ta, '2099-12-01T11:00:00Z');
  const post = await submitSolution(srv.base, sv, id, 'invalid source');
  const url = srv.base + post.headers.get('location') + '/status';
  const store = app.testing.webStore;
  const [sub] = store.listSubmissions({ labId: id });
  assert.ok(sub);
  const reads = t.mock.method(store, 'listVerdictsForSubmission');
  for (const [cookie, status] of /** @type {const} */ ([
    ['', 401],
    [ta, 403],
    [other, 403],
  ])) {
    const res = await fetch(url, { headers: { cookie } });
    assert.equal(res.status, status);
    assert.equal(res.headers.get('content-type'), 'application/problem+json');
  }
  for (const status of /** @type {const} */ (['judging', 'queued', 'judging', 'error', 'judged'])) {
    sub.status = status;
    sub.judgeVerdict = status === 'judged' ? 'CE' : null;
    const res = await fetch(url, { headers: { cookie: sv } });
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await res.json(), {
      id: sub.id,
      status,
      judgeVerdict: sub.judgeVerdict,
      tests: [],
      counted: true,
      publishedAt: null,
    });
  }
  assert.equal(reads.mock.callCount(), 0);
});

test('human gate: Publish rejects student (403) and other-class TA (403), and allows right-class TA (303)', async () => {
  const clock = controllableClock(new Date('2026-12-01T10:00:00Z'));
  const app = createApp({ clock });
  const srv = await start(app);

  try {
    const ta1 = await login(srv.base, 'ta1-token');
    const ta2 = await login(srv.base, 'ta2-token');
    const sv1 = await login(srv.base, 'sv1-token');
    const labId = await createLabWithDeadline(srv.base, ta1, '2026-12-01T11:00:00Z');

    clock.advanceBy(2 * 60 * 60 * 1000);

    const pubStudent = await fetch(`${srv.base}/ta/labs/${labId}/publish`, {
      method: 'POST',
      headers: { cookie: sv1 },
    });
    assert.equal(pubStudent.status, 403);
    assert.equal((await app.testing.webStore.findLab(labId))?.publishedAt, null);

    const pubOtherTa = await fetch(`${srv.base}/ta/labs/${labId}/publish`, {
      method: 'POST',
      headers: { cookie: ta2 },
    });
    assert.equal(pubOtherTa.status, 403);
    assert.equal((await app.testing.webStore.findLab(labId))?.publishedAt, null);

    const pubRightTa = await fetch(`${srv.base}/ta/labs/${labId}/publish`, {
      method: 'POST',
      headers: { cookie: ta1 },
      redirect: 'manual',
    });
    assert.equal(pubRightTa.status, 303);
  } finally {
    await srv.close();
  }
});

test('human gate: Publish rejects before deadline (400), while queued (409), or with undecided items (409), and is idempotent', async () => {
  const clock = controllableClock(new Date('2026-12-01T10:00:00Z'));
  const app = createApp({ clock });
  const srv = await start(app);

  try {
    const ta1 = await login(srv.base, 'ta1-token');
    const sv1 = await login(srv.base, 'sv1-token');
    const sv2 = await login(srv.base, 'sv2-token');
    const labId = await createLabWithDeadline(srv.base, ta1, '2026-12-01T11:00:00Z');
    const reviewUrl = `${srv.base}/ta/labs/${labId}/review`;
    const store = app.testing.webStore;
    const publish = () =>
      fetch(`${srv.base}/ta/labs/${labId}/publish`, {
        method: 'POST',
        headers: { cookie: ta1 },
        redirect: 'manual',
      });

    const source = 'int main() { return 0; }';
    const submissionIds = [];
    for (const student of [sv1, sv2]) {
      const res = await submitSolution(srv.base, student, labId, source);
      assert.equal(res.status, 303);
      const match = /^\/student\/submissions\/(\d+)$/.exec(res.headers.get('location') ?? '');
      assert.ok(match);
      submissionIds.push(Number(match[1]));
    }
    const [subId, passingSubId] = submissionIds;
    assert.ok(subId && passingSubId);

    const pubEarly = await publish();
    assert.equal(pubEarly.status, 400);

    clock.advanceBy(2 * 60 * 60 * 1000);

    const pubQueued = await publish();
    assert.equal(pubQueued.status, 409);

    const lab = await store.findLab(labId);
    assert.ok(lab);
    const [c1, c2] = lab.constraints;
    assert.ok(c1 && c2);
    for (const id of submissionIds) {
      const submission = await store.findSubmission(id);
      assert.ok(submission);
      submission.status = 'judged';
      submission.tests = [{ name: '01', verdict: 'AC' }];
    }

    const v1 = await store.addVerdict({
      submissionId: subId,
      constraintId: c1.id,
      verdict: 'violation',
      evidence: [{ line: 1, text: source }],
      decidedBy: 'model',
      unsureReason: null,
    });
    const v2 = await store.addVerdict({
      submissionId: subId,
      constraintId: c2.id,
      verdict: 'unsure',
      evidence: [],
      decidedBy: 'fallback',
      unsureReason: 'timeout',
    });

    const passes = [];
    for (const constraint of [c1, c2]) {
      passes.push(
        await store.addVerdict({
          submissionId: passingSubId,
          constraintId: constraint.id,
          verdict: 'pass',
          evidence: [],
          decidedBy: 'model',
          unsureReason: null,
        }),
      );
    }

    const pubPending = await publish();
    assert.equal(pubPending.status, 409);
    assert.match(await pubPending.text(), /Còn mục chưa được trợ giảng quyết định/);
    assert.equal((await store.findLab(labId))?.publishedAt, null);
    assert.ok((await store.listVerdictsForLab(labId)).every((entry) => entry.taDecision === null));

    const reloadedQueue = await fetch(reviewUrl, { headers: { cookie: ta1 } });
    assert.equal(reloadedQueue.status, 200);
    const queueHtml = await reloadedQueue.text();
    assert.match(queueHtml, /Chờ TA duyệt<\/div><div class="kpi-value">3 mục<\/div>/);
    const inQueue = new Set(
      Array.from(queueHtml.matchAll(/action="\/ta\/verdicts\/(\d+)"/g), (match) =>
        Number(match[1]),
      ),
    );
    assert.equal(inQueue.size, 3);
    assert.ok(inQueue.has(v1.id) && inQueue.has(v2.id));
    const sampled = passes.find((entry) => inQueue.has(entry.id));
    const unsampled = passes.find((entry) => !inQueue.has(entry.id));
    assert.ok(sampled && unsampled);

    await store.decideVerdict(v1.id, 'pass', []);
    await store.decideVerdict(v2.id, 'violation', [{ line: 1, text: source }]);
    const pubSamplePending = await publish();
    assert.equal(pubSamplePending.status, 409);
    assert.equal((await store.findLab(labId))?.publishedAt, null);

    const decision = await fetch(`${srv.base}/ta/verdicts/${sampled.id}`, {
      method: 'POST',
      headers: { cookie: ta1 },
      body: new URLSearchParams({ decision: 'pass' }),
      redirect: 'manual',
    });
    assert.equal(decision.status, 303);

    const pubOk = await publish();
    assert.equal(pubOk.status, 303);
    assert.equal(pubOk.headers.get('location'), `/ta/labs/${labId}/review`);
    assert.equal(
      (await store.listVerdictsForLab(labId)).find((entry) => entry.id === unsampled.id)
        ?.taDecision,
      null,
    );

    const publishedLab = await store.findLab(labId);
    assert.ok(publishedLab?.publishedAt);

    const pubAgain = await publish();
    assert.equal(pubAgain.status, 303);
    assert.equal((await store.findLab(labId))?.publishedAt, publishedLab.publishedAt);
  } finally {
    await srv.close();
  }
});

test('student lab previews only the newest source and reads TA results only after Publish', async (t) => {
  const clock = controllableClock(new Date('2026-12-01T10:00:00Z'));
  const app = createApp({ clock });
  const srv = await start(app);
  t.after(() => srv.close());
  const ta = await login(srv.base, 'ta1-token');
  const student = await login(srv.base, 'sv1-token');
  const labId = await createLabWithDeadline(srv.base, ta, '2026-12-01T11:00:00Z');
  const store = app.testing.webStore;
  const lab = store.findLab(labId);
  assert.ok(lab);
  const [first, second] = lab.constraints;
  assert.ok(first && second);
  const headers = { cookie: student };
  const url = srv.base + '/student/labs/' + labId;
  const readLab = async () => {
    const response = await fetch(url, { headers });
    assert.equal(response.status, 200);
    return response.text();
  };
  assert.match(await readLab(), /Chưa có bài nộp nào/);
  const previous = await submitSolution(srv.base, student, labId, 'int olderSource;');
  const previousPath = previous.headers.get('location');
  assert.ok(previousPath);
  await submitSolution(srv.base, student, labId, 'int latestSource; // <script>');
  const [older, latest] = store.listSubmissions({ labId });
  assert.ok(older && latest);
  latest.status = 'judged';
  latest.tests = [{ name: '01', verdict: 'AC' }];
  const overruled = store.addVerdict({
    submissionId: latest.id,
    constraintId: first.id,
    verdict: 'violation',
    evidence: [{ line: 1, text: 'model-only evidence' }],
    decidedBy: 'model',
  });
  const confirmed = store.addVerdict({
    submissionId: latest.id,
    constraintId: second.id,
    verdict: 'unsure',
    unsureReason: 'timeout',
  });
  store.decideVerdict(overruled.id, 'pass', []);
  store.decideVerdict(confirmed.id, 'violation', [{ line: 1, text: 'TA-only evidence' }]);
  const reads = t.mock.method(store, 'listVerdictsForSubmission');
  const before = await readLab();
  assert.equal(reads.mock.callCount(), 0);
  assert.ok(before.includes('href="' + previousPath + '"'));
  assert.match(before, /latestSource/);
  assert.match(before, /&lt;script&gt;/);
  assert.match(before, /1\/1 AC/);
  assert.match(before, /Chờ công bố/);
  assert.doesNotMatch(
    before,
    /olderSource|model-only evidence|TA-only evidence|>violation<|>pass<|>unsure<|7 \/ 10/,
  );

  clock.advanceBy(2 * 60 * 60 * 1000);
  const published = await fetch(srv.base + '/ta/labs/' + labId + '/publish', {
    method: 'POST',
    headers: { cookie: ta },
    redirect: 'manual',
  });
  assert.equal(published.status, 303);
  reads.mock.resetCalls();
  const after = await readLab();
  assert.equal(reads.mock.callCount(), 1);
  assert.deepEqual(reads.mock.calls[0]?.arguments, [latest.id]);
  assert.match(after, /TA-only evidence/);
  assert.match(after, /Tổng trừ: <strong>3<\/strong>/);
  assert.match(after, /Điểm constraint: <strong>7 \/ 10<\/strong>/);
  assert.match(after, />pass</);
  assert.match(after, />violation</);
  assert.doesNotMatch(after, /model-only evidence|>unsure<|olderSource|Chờ công bố/);
  const detail = await fetch(srv.base + previousPath, { headers });
  assert.equal(detail.status, 200);
  const html = await detail.text();
  assert.ok(html.includes('data-sub-detail="' + older.id + '"'));
  assert.match(html, /olderSource/);
  assert.doesNotMatch(html, /latestSource|TA-only evidence/);
});

test('human gate: student submission hides verdicts before Publish and shows TA-only deductions after Publish without unsure', async () => {
  const clock = controllableClock(new Date('2026-12-01T10:00:00Z'));
  const app = createApp({ clock });
  const srv = await start(app);

  try {
    const ta1 = await login(srv.base, 'ta1-token');
    const sv1 = await login(srv.base, 'sv1-token');
    const labId = await createLabWithDeadline(srv.base, ta1, '2026-12-01T11:00:00Z');

    const subRes = await submitSolution(srv.base, sv1, labId, 'int main() { return 0; }');
    const subId = Number(
      /\/student\/submissions\/(\d+)/.exec(subRes.headers.get('location') ?? '')?.[1],
    );

    const store = app.testing.webStore;
    const lab = await store.findLab(labId);
    assert.ok(lab);
    const [c1, c2] = lab.constraints;
    assert.ok(c1 && c2);
    const submission = await store.findSubmission(subId);
    assert.ok(submission);
    submission.status = 'judged';
    submission.tests = [{ name: '01', verdict: 'AC' }];

    const v1 = await store.addVerdict({
      submissionId: subId,
      constraintId: c1.id,
      verdict: 'violation',
      evidence: [{ line: 1, text: 'int main() { return 0; }' }],
      decidedBy: 'model',
      unsureReason: null,
    });
    const v2 = await store.addVerdict({
      submissionId: subId,
      constraintId: c2.id,
      verdict: 'unsure',
      evidence: [],
      decidedBy: 'fallback',
      unsureReason: 'timeout',
    });

    const beforeHtml = await (
      await fetch(`${srv.base}/student/submissions/${subId}`, { headers: { cookie: sv1 } })
    ).text();
    assert.match(beforeHtml, /Verdict constraint chưa được công bố/);

    await store.decideVerdict(v1.id, 'pass', []);
    await store.decideVerdict(v2.id, 'violation', [{ line: 1, text: 'int main() { return 0; }' }]);
    clock.advanceBy(2 * 60 * 60 * 1000);

    const pubOk = await fetch(`${srv.base}/ta/labs/${labId}/publish`, {
      method: 'POST',
      headers: { cookie: ta1 },
      redirect: 'manual',
    });
    assert.equal(pubOk.status, 303);

    const afterHtml = await (
      await fetch(`${srv.base}/student/submissions/${subId}`, { headers: { cookie: sv1 } })
    ).text();
    assert.match(afterHtml, /Tổng trừ: <strong>3<\/strong>/);
    assert.match(afterHtml, /Điểm constraint: <strong>7 \/ 10<\/strong>/);
    const mainBody = afterHtml.split('<main>')[1] ?? '';
    assert.doesNotMatch(mainBody, /\bunsure\b/i);
  } finally {
    await srv.close();
  }
});
