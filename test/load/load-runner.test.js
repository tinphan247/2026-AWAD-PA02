import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  historyIdsFrom,
  monotonicNow,
  parseAccounts,
  parseRetryAfter,
  percentile,
  runLoad,
} from '../../load/lib.js';
import { makeLoadTokens } from '../../load/make-tokens.js';
import { markingAccounts } from '../../src/web/marking.js';
import { LOAD_STUDENT_COUNT } from '../../src/web/store.js';

const BASE = 'https://leetkob.test';
const LAB = 7;

/**
 * Behaviour of the fake server for one account's submit attempts.
 * @typedef {'ok' | '429' | '500-stored' | 'lost-unstored' | '403' | 'double'} SubmitStep
 */

/**
 * @param {{
 *   submitSteps?: Record<string, SubmitStep[]>,
 *   pollsUntilDone?: number,
 *   finalStatus?: Record<string, 'judged' | 'error'>,
 *   neverFinish?: string[],
 *   retryAfter?: string,
 *   preexisting?: Record<string, number[]>,
 * }} [behaviour]
 */
function fakeServer(behaviour = {}) {
  let clock = Date.parse('2026-12-15T10:00:00.000Z');
  let nextId = 100;
  /** @type {Map<string, number[]>} */
  const history = new Map(Object.entries(behaviour.preexisting ?? {}));
  /** @type {Map<number, { owner: string, polls: number }>} */
  const submissions = new Map();
  /** @type {Map<string, number>} */
  const attempts = new Map();
  const log = { submits: 0, polls: 0, histories: 0 };

  /** @param {string} owner */
  function create(owner) {
    const id = nextId++;
    history.set(owner, [...(history.get(owner) ?? []), id]);
    submissions.set(id, { owner, polls: 0 });
    return id;
  }

  /** @param {number} id */
  function redirectTo(id) {
    return new Response(null, { status: 303, headers: { location: `/student/submissions/${id}` } });
  }

  /** @type {typeof fetch} */
  async function fetchImpl(input, init = {}) {
    const url = new URL(String(input));
    const headers = /** @type {Record<string, string>} */ (init.headers ?? {});
    const owner = decodeURIComponent(
      /leetkob_session=([^;]+)/.exec(headers.cookie ?? '')?.[1] ?? '',
    );
    assert.equal(init.redirect, 'manual', 'the runner must read the 303 itself');

    if (url.pathname === `/student/labs/${LAB}/submit` && init.method === 'POST') {
      log.submits += 1;
      assert.equal(headers['content-type'], 'application/x-www-form-urlencoded');
      assert.match(String(init.body), /^sourceCode=/);
      const n = attempts.get(owner) ?? 0;
      attempts.set(owner, n + 1);
      const step = behaviour.submitSteps?.[owner]?.[n] ?? 'ok';
      if (step === '429') {
        return new Response('{}', {
          status: 429,
          headers: { 'retry-after': behaviour.retryAfter ?? '3' },
        });
      }
      if (step === '403') return new Response('{}', { status: 403 });
      if (step === '500-stored') {
        create(owner);
        return new Response('{}', { status: 500 });
      }
      if (step === 'lost-unstored') throw new TypeError('fetch failed');
      if (step === 'double') {
        create(owner);
        return redirectTo(create(owner));
      }
      return redirectTo(create(owner));
    }

    const status = /^\/student\/submissions\/(\d+)\/status$/.exec(url.pathname);
    if (status !== null) {
      log.polls += 1;
      const sub = submissions.get(Number(status[1]));
      if (sub === undefined) return new Response('{}', { status: 404 });
      if (sub.owner !== owner) return new Response('{}', { status: 403 });
      sub.polls += 1;
      const done =
        !behaviour.neverFinish?.includes(owner) && sub.polls >= (behaviour.pollsUntilDone ?? 2);
      const final = behaviour.finalStatus?.[owner] ?? 'judged';
      const body = done
        ? { id: Number(status[1]), status: final, judgeVerdict: final === 'judged' ? 'AC' : null }
        : { id: Number(status[1]), status: sub.polls === 1 ? 'queued' : 'judging' };
      return Response.json(body);
    }

    if (url.pathname === `/ops/api/labs/${LAB}/summary`) {
      if (owner !== 'observer-secret') return new Response('{}', { status: 403 });
      assert.ok(url.searchParams.get('from'), 'summary is limited to the run window');
      return Response.json({ labId: LAB, receivedCount: submissions.size, costUsd: 0.01 });
    }

    if (url.pathname === `/student/labs/${LAB}`) {
      log.histories += 1;
      const rows = (history.get(owner) ?? [])
        .map((id) => `<tr class="lc-sub-row" data-sub-id="${id}"><td>#${id}</td></tr>`)
        .join('');
      return new Response(`<table>${rows}</table>`, { status: 200 });
    }

    return new Response('{}', { status: 404 });
  }

  return {
    fetch: fetchImpl,
    now: () => clock,
    /**
     * Virtual time: concurrent sleepers wake at their own target, so the clock
     * moves to the latest target instead of adding every wait together.
     * @param {number} ms
     */
    sleep: async (ms) => {
      const target = clock + Math.max(0, ms);
      await new Promise((resolve) => setImmediate(resolve));
      clock = Math.max(clock, target);
    },
    history,
    log,
  };
}

/** @param {number} n */
function accounts(n) {
  return Array.from({ length: n }, (_, i) => ({ name: `sv${i + 1}`, token: `sv${i + 1}` }));
}

/**
 * @param {ReturnType<typeof fakeServer>} server
 * @param {Partial<import('../../load/lib.js').RunOptions>} [extra]
 */
function run(server, extra = {}) {
  return runLoad({
    baseUrl: BASE + '/',
    labId: LAB,
    accounts: accounts(1),
    sourceCode: 'int main() { return 0; }\n',
    spreadMs: 0,
    pollMs: 1000,
    fetch: server.fetch,
    now: server.now,
    sleep: server.sleep,
    ...extra,
  });
}

/** @param {Awaited<ReturnType<typeof runLoad>>} report @param {string} name */
function account(report, name) {
  const found = report.perAccount.find((r) => r.account === name);
  assert.ok(found, `missing ${name}`);
  return found;
}

describe('load runner against a fake LeeTKOB web server', () => {
  it('reports 80 accepted and 80 judged with no loss or duplicate when every submission succeeds', async () => {
    const server = fakeServer();
    const report = await run(server, { accounts: accounts(80), spreadMs: 10_000 });

    assert.equal(report.accounts, 80);
    assert.equal(report.accepted, 80);
    assert.equal(report.judged, 80);
    assert.equal(report.lost, 0);
    assert.equal(report.pending, 0);
    assert.deepEqual(report.duplicates, {
      accountsWithSeveralSubmissions: [],
      idsSharedAcrossAccounts: [],
    });
    assert.deepEqual(report.verdicts, { AC: 80 });
    assert.equal(report.requests.submissions, 80);
    assert.equal(report.requests.submissionsBeyondFirst, 0);
    assert.equal(report.requests.http5xx, 0);
    assert.ok(report.sendWindowMs !== null && report.sendWindowMs <= 10_000);
    assert.ok(report.latencyMs.p50 !== null && report.latencyMs.p95 !== null);
    assert.ok(report.drainMs !== null);
    assert.equal(new Set(report.perAccount.map((r) => r.submissionId)).size, 80);
  });

  it('waits for Retry-After after a 429 and counts the retry apart from the one real submission', async () => {
    const server = fakeServer({ submitSteps: { sv1: ['429', '429', 'ok'] }, retryAfter: '3' });
    const report = await run(server);

    const sv1 = account(report, 'sv1');
    assert.equal(report.accepted, 1);
    assert.equal(report.judged, 1);
    assert.equal(sv1.retries429, 2);
    assert.equal(sv1.submitRequests, 3);
    assert.equal(report.requests.retries429, 2);
    assert.equal(report.requests.submissionsBeyondFirst, 2);
    assert.deepEqual(server.history.get('sv1')?.length, 1);
    assert.ok(sv1.acceptedAt !== null && sv1.firstRequestAt !== null);
    assert.ok(sv1.acceptedAt - sv1.firstRequestAt >= 6000, 'two 3 s waits');
  });

  it('reconciles a 5xx whose submission was stored instead of submitting again', async () => {
    const server = fakeServer({ submitSteps: { sv1: ['500-stored'] } });
    const report = await run(server);

    const sv1 = account(report, 'sv1');
    assert.equal(sv1.submitRequests, 1);
    assert.equal(sv1.reconciles, 1);
    assert.equal(sv1.submissionId, 100);
    assert.equal(report.judged, 1);
    assert.equal(report.requests.http5xx, 1);
    assert.deepEqual(report.duplicates.accountsWithSeveralSubmissions, []);
  });

  it('resubmits a lost response only after the history shows nothing was stored', async () => {
    const server = fakeServer({ submitSteps: { sv1: ['lost-unstored', 'ok'] } });
    const report = await run(server);

    const sv1 = account(report, 'sv1');
    assert.equal(sv1.submitRequests, 2);
    assert.equal(sv1.reconciles, 1);
    assert.equal(sv1.retriesAfterReconcile, 1);
    assert.equal(report.requests.networkErrors, 1);
    assert.equal(report.judged, 1);
    assert.deepEqual(server.history.get('sv1'), [sv1.submissionId]);
  });

  it('does not take a submission from before the run for the lost one, and flags the lab as not fresh', async () => {
    const server = fakeServer({
      preexisting: { sv1: [7] },
      submitSteps: { sv1: ['lost-unstored', 'ok'] },
    });
    const report = await run(server, { accounts: accounts(2) });

    const sv1 = account(report, 'sv1');
    assert.equal(sv1.submitRequests, 2, 'resubmitted because nothing new was stored');
    assert.notEqual(sv1.submissionId, 7);
    assert.deepEqual(sv1.historyIds, [sv1.submissionId]);
    assert.deepEqual(sv1.preexistingIds, [7]);
    assert.deepEqual(report.labNotFresh, ['sv1']);
    assert.deepEqual(report.duplicates.accountsWithSeveralSubmissions, []);
    assert.equal(report.judged, 2);
  });

  it('treats a judge error as terminal and not as a successful judgement', async () => {
    const server = fakeServer({ finalStatus: { sv2: 'error' } });
    const report = await run(server, { accounts: accounts(2) });

    assert.equal(report.judged, 1);
    assert.equal(report.errored, 1);
    assert.equal(report.pending, 0);
    assert.deepEqual(report.failedByStatus, { error: 1 });
    assert.equal(account(report, 'sv2').finishedAt !== null, true);
  });

  it('still produces a report with slow submissions counted as pending when the deadline passes', async () => {
    const server = fakeServer({ neverFinish: ['sv2'] });
    const report = await run(server, { accounts: accounts(2), deadlineMs: 60_000 });

    assert.equal(report.deadlineReached, true);
    assert.equal(report.judged, 1);
    assert.equal(report.pending, 1);
    assert.equal(report.drainMs, null, 'the queue did not drain');
    assert.deepEqual(report.failedByStatus, { pending: 1 });
    assert.deepEqual(report.historyUnchecked, [], 'final reconciliation ignores the deadline');
  });

  it('flags an account with two stored submissions as a duplicate even though HTTP returned one ID', async () => {
    const server = fakeServer({ submitSteps: { sv1: ['double'] } });
    const report = await run(server, { accounts: accounts(2) });

    assert.equal(report.accepted, 2);
    assert.deepEqual(report.duplicates.accountsWithSeveralSubmissions, ['sv1']);
    assert.deepEqual(account(report, 'sv1').historyIds, [100, 101]);
  });

  it('counts a 403 refusal as lost and does not retry it', async () => {
    const server = fakeServer({ submitSteps: { sv1: ['403'] } });
    const report = await run(server, { accounts: accounts(2) });

    assert.equal(report.lost, 1);
    assert.equal(account(report, 'sv1').submitRequests, 1);
    assert.deepEqual(report.failedByStatus, { 'rejected:403': 1 });
    assert.equal(report.judged, 1);
  });

  it('counts an account refused with 429 on every attempt as lost', async () => {
    const steps = /** @type {SubmitStep[]} */ (Array(10).fill('429'));
    const server = fakeServer({ submitSteps: { sv1: steps } });
    const report = await run(server, { maxSubmitAttempts: 4 });

    assert.equal(report.lost, 1);
    assert.equal(account(report, 'sv1').submitRequests, 4);
    assert.deepEqual(report.failedByStatus, { 'rejected:429': 1 });
    assert.equal(server.history.get('sv1'), undefined);
  });

  it('stops on abort and still returns a report for the work done so far', async () => {
    const server = fakeServer({ neverFinish: ['sv1'] });
    const controller = new AbortController();
    let polls = 0;
    /** @type {typeof fetch} */
    const fetchAndAbort = async (input, init) => {
      if (String(input).endsWith('/status') && ++polls === 3) controller.abort();
      return server.fetch(input, init);
    };
    const report = await run(server, { fetch: fetchAndAbort, signal: controller.signal });

    assert.equal(report.accepted, 1);
    assert.equal(report.pending, 1);
    assert.ok(polls <= 4, `kept polling after abort: ${polls}`);
    assert.deepEqual(account(report, 'sv1').historyIds, [100]);
  });

  it('adds the server lab summary read with the observer account, and skips it without one', async () => {
    const server = fakeServer();
    const withObserver = await run(server, {
      accounts: accounts(2),
      observerToken: 'observer-secret',
    });
    assert.deepEqual(withObserver.serverSummary, {
      status: 200,
      body: { labId: LAB, receivedCount: 2, costUsd: 0.01 },
    });
    assert.doesNotMatch(JSON.stringify(withObserver), /observer-secret/);

    const without = await run(fakeServer());
    assert.equal(without.serverSummary, null);
  });

  it('never puts a session token in the report', async () => {
    const server = fakeServer();
    const secret = [{ name: 'sv1', token: 'tok-secret-123' }];
    const report = await run(server, { accounts: secret });

    assert.equal(report.judged, 1);
    assert.doesNotMatch(JSON.stringify(report), /tok-secret-123/);
  });
});

describe('load runner helpers', () => {
  it('reads Retry-After as seconds or as an HTTP date', () => {
    const now = Date.parse('2026-12-15T10:00:00.000Z');
    assert.equal(parseRetryAfter('5', now), 5000);
    assert.equal(parseRetryAfter('Tue, 15 Dec 2026 10:00:02 GMT', now), 2000);
    assert.equal(parseRetryAfter('Tue, 15 Dec 2026 09:00:00 GMT', now), 0);
    assert.equal(parseRetryAfter('soon', now), null);
    assert.equal(parseRetryAfter(null, now), null);
  });

  it('measures time with a clock that does not follow wall-clock jumps', async (t) => {
    let wall = Date.parse('2026-12-15T11:00:00.000Z');
    t.mock.method(Date, 'now', () => wall);
    const now = monotonicNow();
    const start = now();
    wall += 7 * 60 * 60_000; // the VM clock jumps seven hours
    await new Promise((resolve) => setTimeout(resolve, 20));
    const elapsed = now() - start;
    assert.ok(elapsed >= 15 && elapsed < 1_000, `elapsed ${elapsed} ms`);
    assert.ok(Number.isInteger(start) && Number.isInteger(now()), 'whole milliseconds');
    assert.equal(new Date(start).toISOString(), '2026-12-15T11:00:00.000Z');
  });

  it('generates load tokens that MARKING_ACCOUNTS accepts and that log in as the right alias', () => {
    const generated = makeLoadTokens();
    const required = {
      'admin-token': 'A'.repeat(32),
      'ta1-token': 'B'.repeat(32),
      'sv1-token': 'C'.repeat(32),
      'sv2-token': 'D'.repeat(32),
    };
    const accounts = markingAccounts(JSON.stringify({ ...required, ...generated.markingAccounts }));
    assert.ok(accounts !== null);
    assert.equal(accounts.size, 4 + 81);
    assert.equal(accounts.get(generated.loadTaToken), 'load-ta-token');

    const parsed = parseAccounts(generated.loadAccounts);
    assert.equal(parsed.length, LOAD_STUDENT_COUNT);
    assert.equal(parsed[0]?.name, 'load01');
    assert.equal(accounts.get(parsed[0]?.token ?? ''), 'load01-token');
    assert.equal(accounts.get(parsed[79]?.token ?? ''), 'load80-token');
  });

  it('computes nearest-rank percentiles', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    assert.equal(percentile(values, 50), 50);
    assert.equal(percentile(values, 95), 95);
    assert.equal(percentile([7], 95), 7);
    assert.equal(percentile([], 50), null);
  });

  it('reads unique submission IDs from the student lab page', () => {
    const html = '<tr data-sub-id="12"></tr><tr data-sub-id="9"></tr><a data-sub-id="12">';
    assert.deepEqual(historyIdsFrom(html), [9, 12]);
    assert.deepEqual(historyIdsFrom('<p>Chưa có bài nộp nào</p>'), []);
  });

  it('parses an accounts file with names, bare tokens and comments', () => {
    const text = '# run 1\nsv01,tokA\n\ntokB\r\n  sv03 , tokC  \n';
    assert.deepEqual(parseAccounts(text), [
      { name: 'sv01', token: 'tokA' },
      { name: 'account-02', token: 'tokB' },
      { name: 'sv03', token: 'tokC' },
    ]);
  });

  it('parses accounts separated by semicolons, as passed in one env var', () => {
    assert.deepEqual(parseAccounts('sv01,tokA;sv02,tokB;'), [
      { name: 'sv01', token: 'tokA' },
      { name: 'sv02', token: 'tokB' },
    ]);
  });
});
