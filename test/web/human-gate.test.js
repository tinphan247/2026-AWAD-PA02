import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

import { createApp } from '../../src/app.js';

/**
 * @param {Date} initial
 */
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
 * @param {string} deadlineIso
 */
async function createLabWithDeadline(base, taCookie, deadlineIso) {
  const payload = multipart(
    {
      title: 'Human gate lab',
      statement: 'Sort array.',
      constraints: 'Do not call `std::sort`. | 5\nUse O(n) space. | 3',
      deadline: deadlineIso,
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

test('human gate: deadline blocks late submissions and Publish enforces roles, deadline, and review queue', async () => {
  const clock = controllableClock(new Date('2026-12-01T10:00:00Z'));
  const app = createApp({ clock });
  const srv = await start(app);

  try {
    const ta1 = await login(srv.base, 'ta1-token');
    const ta2 = await login(srv.base, 'ta2-token');
    const sv1 = await login(srv.base, 'sv1-token');

    const labId = await createLabWithDeadline(srv.base, ta1, '2026-12-01T11:00:00Z');

    // Submit before deadline -> 303
    const subRes = await fetch(`${srv.base}/student/labs/${labId}/submit`, {
      method: 'POST',
      headers: { cookie: sv1, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ sourceCode: 'int main() { return 0; }' }).toString(),
      redirect: 'manual',
    });
    assert.equal(subRes.status, 303);
    const subId = Number(
      /\/student\/submissions\/(\d+)/.exec(subRes.headers.get('location') ?? '')?.[1],
    );

    // Publish as student -> 403
    const pubStudent = await fetch(`${srv.base}/ta/labs/${labId}/publish`, {
      method: 'POST',
      headers: { cookie: sv1 },
    });
    assert.equal(pubStudent.status, 403);

    // Publish as TA of another class -> 403
    const pubOtherTa = await fetch(`${srv.base}/ta/labs/${labId}/publish`, {
      method: 'POST',
      headers: { cookie: ta2 },
    });
    assert.equal(pubOtherTa.status, 403);

    // Publish before deadline -> 400
    const pubEarly = await fetch(`${srv.base}/ta/labs/${labId}/publish`, {
      method: 'POST',
      headers: { cookie: ta1 },
    });
    assert.equal(pubEarly.status, 400);

    // Advance past deadline
    clock.advanceBy(2 * 60 * 60 * 1000);

    // Late submission rejected -> 403
    const lateRes = await fetch(`${srv.base}/student/labs/${labId}/submit`, {
      method: 'POST',
      headers: { cookie: sv1, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ sourceCode: 'int main() { return 1; }' }).toString(),
      redirect: 'manual',
    });
    assert.equal(lateRes.status, 403);

    // Publish while submission is still queued -> 409
    const pubQueued = await fetch(`${srv.base}/ta/labs/${labId}/publish`, {
      method: 'POST',
      headers: { cookie: ta1 },
    });
    assert.equal(pubQueued.status, 409);

    // Judge submission with one violation (model) and one unsure (model)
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

    // Publish while review queue still has undecided items -> 409
    const pubPending = await fetch(`${srv.base}/ta/labs/${labId}/publish`, {
      method: 'POST',
      headers: { cookie: ta1 },
    });
    assert.equal(pubPending.status, 409);

    // TA overrides model violation -> pass, and decides unsure -> violation
    await store.decideVerdict(v1.id, 'pass', []);
    await store.decideVerdict(v2.id, 'violation', [{ line: 1, text: 'int main() { return 0; }' }]);

    // Before publish, student page hides verdicts
    const beforeHtml = await (
      await fetch(`${srv.base}/student/submissions/${subId}`, { headers: { cookie: sv1 } })
    ).text();
    assert.match(beforeHtml, /Verdict constraint chưa được công bố/);

    // Publish succeeds -> 303
    const pubOk = await fetch(`${srv.base}/ta/labs/${labId}/publish`, {
      method: 'POST',
      headers: { cookie: ta1 },
      redirect: 'manual',
    });
    assert.equal(pubOk.status, 303);

    const publishedLab = await store.findLab(labId);
    assert.ok(publishedLab?.publishedAt);

    // Second publish is idempotent and keeps the same timestamp
    const pubAgain = await fetch(`${srv.base}/ta/labs/${labId}/publish`, {
      method: 'POST',
      headers: { cookie: ta1 },
      redirect: 'manual',
    });
    assert.equal(pubAgain.status, 303);
    assert.equal((await store.findLab(labId))?.publishedAt, publishedLab.publishedAt);

    // After publish, deductions reflect TA decisions only (3, not 5), and never expose 'unsure'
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
