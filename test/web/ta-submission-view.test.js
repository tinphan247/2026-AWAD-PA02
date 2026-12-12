import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

import { createApp } from '../../src/app.js';

/** @param {ReturnType<typeof createApp>} app */
async function start(app) {
  const server = createServer(app.handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('no address');
  return {
    base: `http://127.0.0.1:${address.port}`,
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
  return (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
}

/**
 * A lab and one submission with two verdicts, made straight in the store so
 * the test never runs the checker or a model.
 *
 * @param {ReturnType<typeof createApp>} app
 * @param {string} sourceCode
 */
async function seedSubmission(app, sourceCode) {
  const store = app.testing.webStore;
  const lab = store.createLab({
    classId: 1,
    title: 'View lab',
    statement: 'Sort.',
    tests: [{ name: '01', input: '1\n', output: '1\n' }],
    constraints: [
      { text: 'Do not call `std::sort`.', deduction: 5 },
      { text: 'Use O(n) space.', deduction: 3 },
    ],
    createdBy: 2,
    now: new Date('2026-12-01T10:00:00Z'),
    deadlineAt: new Date('2026-12-01T11:00:00.000Z'),
  });
  const submission = store.createSubmission({
    labId: lab.id,
    studentId: 4,
    sourceCode,
    submittedAt: '2026-12-01T10:30:00.000Z',
  });
  const first = lab.constraints[0];
  const second = lab.constraints[1];
  assert.ok(first && second);
  const flagged = store.addVerdict({
    submissionId: submission.id,
    constraintId: first.id,
    verdict: 'violation',
    evidence: [{ line: 2, text: 'std::sort(a);' }],
    decidedBy: 'hard_rule',
  });
  store.addVerdict({
    submissionId: submission.id,
    constraintId: second.id,
    verdict: 'unsure',
    decidedBy: 'fallback',
    unsureReason: 'timeout',
  });
  return { lab, submission, flagged };
}

const SOURCE = 'int main() {\n  std::sort(a);\n  return 0;\n}';

/** @param {string} base @param {string} cookie @param {number} id */
function view(base, cookie, id) {
  return fetch(`${base}/ta/submissions/${id}`, { headers: { cookie }, redirect: 'manual' });
}

test('TA view: the TA of the class sees the source, its line numbers and the verdicts', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission } = await seedSubmission(app, SOURCE);
    const ta1 = await login(srv.base, 'ta1-token');
    const res = await view(srv.base, ta1, submission.id);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /<td class="ln">2<\/td><td class="src"> {2}std::sort\(a\);<\/td>/);
    assert.match(html, /<td class="ln">4<\/td>/);
    assert.match(html, /Phan Trung Tín/);
    assert.match(html, /unsure: timeout/);
    assert.match(html, /bởi hard_rule/);
  } finally {
    await srv.close();
  }
});

test('TA view: an admin can open any submission', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission } = await seedSubmission(app, SOURCE);
    const admin = await login(srv.base, 'admin-token');
    assert.equal((await view(srv.base, admin, submission.id)).status, 200);
  } finally {
    await srv.close();
  }
});

test('lab info is inside the student statement and in the header for staff', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { lab, submission } = await seedSubmission(app, SOURCE);
    const student = await login(srv.base, 'sv1-token');
    const res = await fetch(`${srv.base}/student/labs/${lab.id}`, { headers: { cookie: student } });
    assert.equal(res.status, 200);
    const html = await res.text();
    const header = html.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0] ?? '';
    assert.doesNotMatch(header, /workspace-lab-meta/);
    assert.match(header, /form="student-submit-form" class="btn btn-primary btn-sm"/);
    assert.match(
      html,
      /<main\b[^>]*>[\s\S]*?<div class="student-lab-info"><h1 class="workspace-lab-title"/,
    );

    for (const token of ['ta1-token', 'admin-token']) {
      const cookie = await login(srv.base, token);
      const staffRes = await view(srv.base, cookie, submission.id);
      assert.equal(staffRes.status, 200);
      const staffHeader =
        (await staffRes.text()).match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0] ?? '';
      assert.match(staffHeader, /class="workspace-lab"[\s\S]*?class="workspace-lab-meta"/);
    }
  } finally {
    await srv.close();
  }
});

test('TA view: a visitor who is not logged in is sent to the login page', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission } = await seedSubmission(app, SOURCE);
    const res = await fetch(`${srv.base}/ta/submissions/${submission.id}`, { redirect: 'manual' });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), '/');
  } finally {
    await srv.close();
  }
});

test('TA view: a student cannot open a submission, not even their own', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission } = await seedSubmission(app, SOURCE);
    const sv1 = await login(srv.base, 'sv1-token');
    const res = await view(srv.base, sv1, submission.id);
    assert.equal(res.status, 403);
    assert.doesNotMatch(await res.text(), /std::sort/);
  } finally {
    await srv.close();
  }
});

test('TA view: a TA of another class is refused with 403 and sees no source', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission } = await seedSubmission(app, SOURCE);
    const ta2 = await login(srv.base, 'ta2-token');
    const res = await view(srv.base, ta2, submission.id);
    assert.equal(res.status, 403);
    assert.doesNotMatch(await res.text(), /std::sort/);
  } finally {
    await srv.close();
  }
});

test('TA view: an unknown submission is 404 and POST is 405', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission } = await seedSubmission(app, SOURCE);
    const ta1 = await login(srv.base, 'ta1-token');
    assert.equal((await view(srv.base, ta1, 9999)).status, 404);
    const post = await fetch(`${srv.base}/ta/submissions/${submission.id}`, {
      method: 'POST',
      headers: { cookie: ta1 },
    });
    assert.equal(post.status, 405);
  } finally {
    await srv.close();
  }
});

test('TA view: source code is escaped, so a script in it is shown as text', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission } = await seedSubmission(
      app,
      '<script>alert(1)</script>\n"><img src=x onerror=alert(2)>',
    );
    const ta1 = await login(srv.base, 'ta1-token');
    const html = await (await view(srv.base, ta1, submission.id)).text();
    assert.doesNotMatch(html, /<script>alert\(1\)/);
    assert.doesNotMatch(html, /<img src=x/);
    assert.match(html, /&lt;script&gt;alert\(<span class="cpp-number">1<\/span>\)&lt;\/script&gt;/);
  } finally {
    await srv.close();
  }
});

test('TA view: the lines quoted as evidence are highlighted and linked', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission } = await seedSubmission(app, SOURCE);
    const ta1 = await login(srv.base, 'ta1-token');
    const html = await (await view(srv.base, ta1, submission.id)).text();
    assert.match(html, /<tr id="L2" class="hl">/);
    assert.match(html, /<tr id="L1">/);
    assert.doesNotMatch(html, /<tr id="L3" class="hl">/);
    assert.match(html, /<a href="#L2">dòng 2<\/a>/);
  } finally {
    await srv.close();
  }
});

test('TA view: only the workspace script is authorized by the uncached response CSP', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission } = await seedSubmission(app, SOURCE);
    const ta1 = await login(srv.base, 'ta1-token');
    const res = await view(srv.base, ta1, submission.id);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const csp = res.headers.get('content-security-policy') ?? '';
    assert.match(csp, /default-src 'none'/);
    const scripts = Array.from(
      (await res.text()).matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g),
    );
    assert.equal(scripts.length, 1);
    const [script] = scripts;
    assert.ok(script);
    assert.equal(script[1], ' id="workspace-script"');
    const hash = createHash('sha256')
      .update(script[2] ?? '')
      .digest('base64');
    assert.equal(
      csp.split('; ').find((part) => part.startsWith('script-src')),
      "script-src 'sha256-" + hash + "'",
    );
  } finally {
    await srv.close();
  }
});

test('TA view: serving the page writes no source code to the console', async () => {
  const app = createApp();
  const srv = await start(app);
  /** @type {string[]} */
  const written = [];
  const original = { log: console.log, error: console.error, warn: console.warn };
  for (const name of /** @type {const} */ (['log', 'error', 'warn'])) {
    console[name] = (...args) => {
      written.push(args.map(String).join(' '));
    };
  }
  try {
    const { submission } = await seedSubmission(app, 'SECRET_MARKER_12345');
    const ta1 = await login(srv.base, 'ta1-token');
    await view(srv.base, ta1, submission.id);
    await view(srv.base, ta1, 9999);
  } finally {
    Object.assign(console, original);
    await srv.close();
  }
  assert.equal(written.filter((line) => line.includes('SECRET_MARKER_12345')).length, 0);
});

test('TA view: a decision made on the page returns to the page, and the verdict is saved', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission, flagged } = await seedSubmission(app, SOURCE);
    const ta1 = await login(srv.base, 'ta1-token');
    const res = await fetch(`${srv.base}/ta/verdicts/${flagged.id}`, {
      method: 'POST',
      headers: { cookie: ta1, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        decision: 'violation',
        evidence: '2|std::sort(a);',
        next: `/ta/submissions/${submission.id}`,
      }).toString(),
      redirect: 'manual',
    });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), `/ta/submissions/${submission.id}#verdicts`);
    assert.equal(app.testing.webStore.findVerdict(flagged.id)?.taDecision, 'violation');
  } finally {
    await srv.close();
  }
});

test('TA view: a decision cannot redirect to any other address', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { lab, flagged } = await seedSubmission(app, SOURCE);
    const ta1 = await login(srv.base, 'ta1-token');
    const res = await fetch(`${srv.base}/ta/verdicts/${flagged.id}`, {
      method: 'POST',
      headers: { cookie: ta1, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        decision: 'pass',
        next: 'https://evil.example/',
      }).toString(),
      redirect: 'manual',
    });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), `/ta/labs/${lab.id}/review`);
  } finally {
    await srv.close();
  }
});

test('TA view: the review page links each submission to its page', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { lab, submission } = await seedSubmission(app, SOURCE);
    const ta1 = await login(srv.base, 'ta1-token');
    const res = await fetch(`${srv.base}/ta/labs/${lab.id}/review?tab=all`, {
      headers: { cookie: ta1 },
    });
    assert.equal(res.status, 200);
    assert.match(
      await res.text(),
      new RegExp(`<a href="/ta/submissions/${submission.id}\\?tab=all">#${submission.id}</a>`),
    );
  } finally {
    await srv.close();
  }
});

test('TA view: previous and next go to the neighbouring counted submissions of the lab', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { lab, submission: first } = await seedSubmission(app, SOURCE);
    const store = app.testing.webStore;
    const second = store.createSubmission({
      labId: lab.id,
      studentId: 5,
      sourceCode: 'b',
      submittedAt: '2026-12-01T10:31:00.000Z',
    });
    const third = store.createSubmission({
      labId: lab.id,
      studentId: 6,
      sourceCode: 'c',
      submittedAt: '2026-12-01T10:32:00.000Z',
    });
    // The default (and only) tab the pager is checked on here is the queue
    // tab, so every submission in this walk needs a verdict that is actually
    // in the queue (FAQ-10) — a `violation` always is.
    const [constraint] = lab.constraints;
    assert.ok(constraint);
    store.addVerdict({
      submissionId: second.id,
      constraintId: constraint.id,
      verdict: 'violation',
      evidence: [{ line: 1, text: 'b' }],
      decidedBy: 'hard_rule',
    });
    store.addVerdict({
      submissionId: third.id,
      constraintId: constraint.id,
      verdict: 'violation',
      evidence: [{ line: 1, text: 'c' }],
      decidedBy: 'hard_rule',
    });
    const ta1 = await login(srv.base, 'ta1-token');

    const middle = await (await view(srv.base, ta1, second.id)).text();
    assert.match(
      middle,
      new RegExp(`href="/ta/submissions/${first.id}\\?tab=queue" aria-label="Bài trước`),
    );
    assert.match(
      middle,
      new RegExp(`href="/ta/submissions/${third.id}\\?tab=queue" aria-label="Bài sau`),
    );

    const start1 = await (await view(srv.base, ta1, first.id)).text();
    assert.doesNotMatch(start1, /href="[^"]*" aria-label="Bài trước/);
    assert.match(start1, /<button type="button" disabled aria-label="Bài trước"/);
    const end = await (await view(srv.base, ta1, third.id)).text();
    assert.doesNotMatch(end, /href="[^"]*" aria-label="Bài sau/);
    assert.match(end, /<button type="button" disabled aria-label="Bài sau"/);
  } finally {
    await srv.close();
  }
});

test('TA view: previous and next skip a replaced submission that is no longer counted', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { lab, submission: old } = await seedSubmission(app, SOURCE);
    const store = app.testing.webStore;
    const other = store.createSubmission({
      labId: lab.id,
      studentId: 5,
      sourceCode: 'b',
      submittedAt: '2026-12-01T10:31:00.000Z',
    });
    // Student 4 submits again: the first submission stops counting.
    const replacement = store.createSubmission({
      labId: lab.id,
      studentId: 4,
      sourceCode: 'c',
      submittedAt: '2026-12-01T10:40:00.000Z',
    });
    // The pager is checked here on the default queue tab, so `other` and
    // `replacement` need a verdict that is actually in the queue (FAQ-10).
    const [constraint] = lab.constraints;
    assert.ok(constraint);
    store.addVerdict({
      submissionId: other.id,
      constraintId: constraint.id,
      verdict: 'violation',
      evidence: [{ line: 1, text: 'b' }],
      decidedBy: 'hard_rule',
    });
    store.addVerdict({
      submissionId: replacement.id,
      constraintId: constraint.id,
      verdict: 'violation',
      evidence: [{ line: 1, text: 'c' }],
      decidedBy: 'hard_rule',
    });
    const ta1 = await login(srv.base, 'ta1-token');
    const html = await (await view(srv.base, ta1, other.id)).text();
    assert.doesNotMatch(html, new RegExp(`/ta/submissions/${old.id}[?"]`));
    assert.match(
      html,
      new RegExp(`href="/ta/submissions/${replacement.id}\\?tab=queue" aria-label="Bài sau`),
    );
  } finally {
    await srv.close();
  }
});

test('TA view: lines are numbered like the checker, not split on a lone \\r', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    // Old Mac line endings: three lines with no `\n` at all. The hard-rule
    // engine (`src/checker/hard-rules/engine.js`) and the model judge
    // (`src/model/judge.js`) both split on `\n` only, so this is one line to
    // them; the TA page must number it the same way, not as three lines.
    const { submission } = await seedSubmission(app, 'a\rb\rc');
    const ta1 = await login(srv.base, 'ta1-token');
    const html = await (await view(srv.base, ta1, submission.id)).text();
    // A literal \r is a JS regex line terminator, so "." will not stand in for
    // it; check the row text directly instead.
    assert.ok(html.includes('<tr id="L1"><td class="ln">1</td><td class="src">a\rb\rc</td></tr>'));
    assert.doesNotMatch(html, /<tr id="L2"/);
    assert.match(html, /· 1 dòng/);
  } finally {
    await srv.close();
  }
});

test('TA view: a trailing \\r before the newline is stripped from the line number, like the checker', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission } = await seedSubmission(app, 'first\r\nsecond\r\n');
    const ta1 = await login(srv.base, 'ta1-token');
    const html = await (await view(srv.base, ta1, submission.id)).text();
    // seedSubmission always cites line 2 as evidence, so L2 also carries the
    // "hl" class here; that is not what this test is about.
    assert.match(html, /<tr id="L1"><td class="ln">1<\/td><td class="src">first<\/td>/);
    assert.match(html, /<tr id="L2"[^>]*><td class="ln">2<\/td><td class="src">second<\/td>/);
    assert.doesNotMatch(html, /<tr id="L3"/);
  } finally {
    await srv.close();
  }
});

test('TA view: a passed verdict no longer highlights its stale model evidence', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission, flagged } = await seedSubmission(app, SOURCE);
    const ta1 = await login(srv.base, 'ta1-token');

    const before = await (await view(srv.base, ta1, submission.id)).text();
    assert.match(before, /<tr id="L2" class="hl">/);

    const res = await fetch(`${srv.base}/ta/verdicts/${flagged.id}`, {
      method: 'POST',
      headers: { cookie: ta1, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        decision: 'pass',
        next: `/ta/submissions/${submission.id}`,
      }).toString(),
      redirect: 'manual',
    });
    assert.equal(res.status, 303);

    const after = await (await view(srv.base, ta1, submission.id)).text();
    assert.doesNotMatch(after, /<tr id="L2" class="hl">/);
    assert.match(after, /<tr id="L2">/);
  } finally {
    await srv.close();
  }
});

test('TA view: an evidence line past the end of the source is rejected, not saved', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission, flagged } = await seedSubmission(app, SOURCE);
    const ta1 = await login(srv.base, 'ta1-token');

    const res = await fetch(`${srv.base}/ta/verdicts/${flagged.id}`, {
      method: 'POST',
      headers: { cookie: ta1, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        decision: 'violation',
        evidence: '120|sort(a);',
        next: `/ta/submissions/${submission.id}`,
      }).toString(),
      redirect: 'manual',
    });
    assert.equal(res.status, 400);
    const html = await res.text();
    // The rejected form sends the TA back to the submission, not to '/'.
    assert.match(html, new RegExp(`href="/ta/submissions/${submission.id}">← Quay lại`));

    const after = await (await view(srv.base, ta1, submission.id)).text();
    assert.doesNotMatch(after, /dòng 120/);
  } finally {
    await srv.close();
  }
});

test('TA view: a final newline in the source does not add an empty last line', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission } = await seedSubmission(app, 'first\nsecond\n');
    const ta1 = await login(srv.base, 'ta1-token');
    const html = await (await view(srv.base, ta1, submission.id)).text();
    assert.match(html, /<tr id="L2"/);
    assert.doesNotMatch(html, /<tr id="L3"/);
    assert.match(html, /· 2 dòng/);
  } finally {
    await srv.close();
  }
});

test('TA view: the review page keeps its tab in the link and anchors each submission', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { lab, submission } = await seedSubmission(app, SOURCE);
    const ta1 = await login(srv.base, 'ta1-token');
    const html = await (
      await fetch(`${srv.base}/ta/labs/${lab.id}/review?tab=all`, { headers: { cookie: ta1 } })
    ).text();
    assert.match(html, new RegExp(`<tr id="s${submission.id}">`));
    assert.equal(html.split(`id="s${submission.id}"`).length, 2, 'one anchor per submission');
    assert.match(html, new RegExp(`href="/ta/submissions/${submission.id}\\?tab=all"`));
  } finally {
    await srv.close();
  }
});

test('TA view: going back from a submission lands on its row in the tab the TA came from', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { lab, submission } = await seedSubmission(app, SOURCE);
    const ta1 = await login(srv.base, 'ta1-token');
    const fromAll = await (
      await fetch(`${srv.base}/ta/submissions/${submission.id}?tab=all`, {
        headers: { cookie: ta1 },
      })
    ).text();
    assert.match(
      fromAll,
      new RegExp(`href="/ta/labs/${lab.id}/review\\?tab=all#s${submission.id}"`),
    );
    const fromQueue = await (await view(srv.base, ta1, submission.id)).text();
    assert.match(
      fromQueue,
      new RegExp(`href="/ta/labs/${lab.id}/review\\?tab=queue#s${submission.id}"`),
    );
    const junk = await (
      await fetch(`${srv.base}/ta/submissions/${submission.id}?tab=%22%3E%3Cx`, {
        headers: { cookie: ta1 },
      })
    ).text();
    assert.match(junk, /\?tab=queue#s/);
    assert.doesNotMatch(junk, /<x/);
  } finally {
    await srv.close();
  }
});

test('TA view: verdicts are a table on the left and the source is on the right, side by side', async () => {
  const app = createApp();
  const srv = await start(app);
  try {
    const { submission } = await seedSubmission(app, SOURCE);
    const ta1 = await login(srv.base, 'ta1-token');
    const html = await (await view(srv.base, ta1, submission.id)).text();
    assert.match(html, /<div class="split">/);
    const left = html.indexOf('class="pane verdicts"');
    const right = html.indexOf('class="pane source"');
    assert.ok(left > 0 && right > left, 'verdict pane comes first, source pane second');
    const table = html.indexOf('<table class="vtable">');
    assert.ok(table > left && table < right, 'verdicts are a table in the left pane');
    assert.match(html, /<th>Constraint<\/th><th>Verdict<\/th><th>Evidence<\/th><th>TA<\/th>/);
    assert.ok(html.indexOf('<table class="code">') > right);
    assert.match(html, /<h2 id="verdicts">/);
    assert.match(html, /<main class="wide">/);
  } finally {
    await srv.close();
  }
});

test('TA view: the verdict table header does not float over the rows when the pane scrolls', async () => {
  const html = await import('../../src/web/html.js');
  const page = html.layout({ title: 't', body: '<p>x</p>' });
  assert.doesNotMatch(page, /table\.vtable th \{[^}]*position: sticky/);
  assert.match(page, /\.pane h2 \{[^}]*position: sticky/);
});
