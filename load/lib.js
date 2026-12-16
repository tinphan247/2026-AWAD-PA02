/**
 * PA5 C4 load runner. Talks to the public web contract only
 * (docs/contract/pa5-web.md): POST /student/labs/:id/submit, then
 * GET /student/submissions/:id/status. No database access.
 *
 * Rules taken from the contract:
 * - Retry a submission only after a definite refusal such as 429, respecting
 *   Retry-After.
 * - On a lost or 5xx response, reconcile against the student's history in the
 *   run lab before sending another submission.
 * - Poll one request at a time while `queued` or `judging`; `judged` and
 *   `error` are terminal.
 */

const SESSION_COOKIE = 'leetkob_session';
const SUBMISSION_LOCATION = /\/student\/submissions\/(\d+)(?:[/?#]|$)/;
const HISTORY_ID = /data-sub-id="(\d+)"/g;

/**
 * @typedef {object} Account
 * @property {string} name  label used in the report; never a token
 * @property {string} token session token for the student account
 */

/**
 * @typedef {object} RunOptions
 * @property {string} baseUrl
 * @property {number} labId
 * @property {Account[]} accounts
 * @property {string} sourceCode
 * @property {number} [spreadMs]        window to start all submissions in (default 10 s)
 * @property {number} [deadlineMs]      total budget from start (default 15 min)
 * @property {number} [pollMs]          delay between status polls (default 2 s)
 * @property {number} [requestTimeoutMs] per request timeout (default 30 s)
 * @property {number} [maxSubmitAttempts] attempts per account, refusals included (default 8)
 * @property {number} [maxRetryAfterMs] cap on a single Retry-After wait (default 30 s)
 * @property {typeof fetch} [fetch]
 * @property {() => number} [now]
 * @property {(ms: number) => Promise<void>} [sleep]
 * @property {AbortSignal} [signal]  stop early and still return a report
 * @property {string} [observerToken] read-only ops account; adds the server's lab summary
 *   (model calls, cost, queue drain) from GET /ops/api/labs/:id/summary
 */

/**
 * @typedef {object} AccountResult
 * @property {string} account
 * @property {number | null} submissionId
 * @property {'judged' | 'error' | 'pending' | 'rejected' | 'unknown'} outcome
 * @property {string | null} judgeVerdict
 * @property {number | null} refusedStatus  HTTP status of the final refusal, if any
 * @property {number | null} firstRequestAt epoch ms
 * @property {number | null} acceptedAt     epoch ms
 * @property {number | null} finishedAt     epoch ms
 * @property {number} submitRequests
 * @property {number} retries429
 * @property {number} retriesAfterReconcile
 * @property {number} reconciles
 * @property {boolean} historyChecked     final reconciliation read the history
 * @property {number[]} historyIds         new IDs found in the final reconciliation
 * @property {number[]} preexistingIds     IDs already in the lab before the run
 */

/** @param {number} ms */
function realSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

/**
 * Epoch milliseconds that never jump. The wall clock is read once; durations
 * come from the monotonic clock. A run in Docker Desktop saw Date.now() jump
 * by seven hours mid-run, which made a 10 s send window read as 25 203 623 ms.
 * @returns {() => number}
 */
export function monotonicNow() {
  const wallAtStart = Date.now();
  const monoAtStart = performance.now();
  // Whole milliseconds: AbortSignal.timeout() rejects fractions.
  return () => wallAtStart + Math.round(performance.now() - monoAtStart);
}

/**
 * Retry-After is either delta-seconds or an HTTP date.
 * @param {string | null} header
 * @param {number} now
 * @returns {number | null} milliseconds, or null when absent or unreadable
 */
export function parseRetryAfter(header, now) {
  if (header === null) return null;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1000;
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

/**
 * Nearest-rank percentile.
 * @param {number[]} values
 * @param {number} p 0..100
 * @returns {number | null}
 */
export function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[Math.min(rank, sorted.length) - 1] ?? null;
}

/**
 * Submission IDs listed on the student's lab page.
 * @param {string} html
 * @returns {number[]}
 */
export function historyIdsFrom(html) {
  const ids = new Set();
  for (const match of html.matchAll(HISTORY_ID)) ids.add(Number(match[1]));
  return [...ids].sort((a, b) => a - b);
}

/**
 * Accounts: one per line or separated by `;` (for an env var), each
 * `name,token` or just `token`. A line starting with `#` is a comment.
 * @param {string} text
 * @returns {Account[]}
 */
export function parseAccounts(text) {
  return text
    .split(/\r?\n|;/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line, index) => {
      const comma = line.indexOf(',');
      return comma === -1
        ? { name: `account-${String(index + 1).padStart(2, '0')}`, token: line }
        : { name: line.slice(0, comma).trim(), token: line.slice(comma + 1).trim() };
    });
}

/**
 * @param {RunOptions} options
 */
export async function runLoad(options) {
  const {
    labId,
    accounts,
    sourceCode,
    spreadMs = 10_000,
    deadlineMs = 15 * 60_000,
    pollMs = 2_000,
    requestTimeoutMs = 30_000,
    maxSubmitAttempts = 8,
    maxRetryAfterMs = 30_000,
    fetch: doFetch = globalThis.fetch,
    now = monotonicNow(),
    sleep = realSleep,
    signal,
    observerToken,
  } = options;
  const baseUrl = options.baseUrl.replace(/\/+$/, '');

  // Set once the baseline is read, just before the first submission.
  let startedAt = now();
  let deadline = Infinity;
  signal?.addEventListener('abort', () => {
    deadline = Math.min(deadline, now());
  });
  const counters = { submit: 0, status: 0, history: 0, http5xx: 0, networkErrors: 0 };

  /**
   * @param {string} token
   * @param {string} path
   * @param {RequestInit} [init]
   * @param {boolean} [final] final reconciliation: ignore the run deadline and abort
   * @returns {Promise<Response | null>} null on a network error or timeout
   */
  async function request(token, path, init = {}, final = false) {
    const remaining = final ? requestTimeoutMs : deadline - now();
    try {
      const response = await doFetch(baseUrl + path, {
        ...init,
        redirect: 'manual',
        headers: {
          accept: 'application/json',
          cookie: `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
          ...init.headers,
        },
        signal: AbortSignal.any([
          AbortSignal.timeout(Math.max(1, Math.floor(Math.min(requestTimeoutMs, remaining)))),
          ...(signal && !final ? [signal] : []),
        ]),
      });
      if (response.status >= 500) counters.http5xx += 1;
      return response;
    } catch {
      counters.networkErrors += 1;
      return null;
    }
  }

  /**
   * @param {Account} account
   * @param {boolean} [final]
   * @returns {Promise<number[] | null>}
   */
  async function readHistory(account, final = false) {
    counters.history += 1;
    const response = await request(
      account.token,
      `/student/labs/${labId}`,
      { headers: { accept: 'text/html' } },
      final,
    );
    if (response === null || !response.ok) return null;
    return historyIdsFrom(await response.text());
  }

  /**
   * @param {Account} account
   * @param {number} index
   * @param {Set<number>} before IDs already in the lab before this run
   * @returns {Promise<AccountResult>}
   */
  async function runAccount(account, index, before) {
    /** @type {AccountResult} */
    const result = {
      account: account.name,
      submissionId: null,
      outcome: 'unknown',
      judgeVerdict: null,
      refusedStatus: null,
      firstRequestAt: null,
      acceptedAt: null,
      finishedAt: null,
      submitRequests: 0,
      retries429: 0,
      retriesAfterReconcile: 0,
      reconciles: 0,
      historyChecked: false,
      historyIds: [],
      preexistingIds: [...before],
    };

    const offset = accounts.length <= 1 ? 0 : (spreadMs * index) / (accounts.length - 1);
    await sleep(startedAt + offset - now());

    let backoff = 500;
    submit: while (result.submissionId === null && now() < deadline) {
      if (result.submitRequests >= maxSubmitAttempts) break;
      result.submitRequests += 1;
      counters.submit += 1;
      result.firstRequestAt ??= now();
      const response = await request(account.token, `/student/labs/${labId}/submit`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ sourceCode }).toString(),
      });

      if (response !== null && response.status >= 300 && response.status < 400) {
        const match = SUBMISSION_LOCATION.exec(response.headers.get('location') ?? '');
        if (match !== null) {
          result.submissionId = Number(match[1]);
          result.acceptedAt = now();
          break;
        }
      }

      if (response !== null && response.status === 429) {
        // Definite refusal: nothing was created, so resubmitting is safe.
        result.retries429 += 1;
        const wait = parseRetryAfter(response.headers.get('retry-after'), now()) ?? backoff;
        backoff = Math.min(backoff * 2, maxRetryAfterMs);
        await sleep(Math.min(wait, maxRetryAfterMs, deadline - now()));
        continue;
      }

      if (response !== null && response.status >= 400 && response.status < 500) {
        // Any other 4xx is a definite refusal that a retry will not fix.
        result.outcome = 'rejected';
        result.refusedStatus = response.status;
        return result;
      }

      // Lost response, 5xx, or a redirect without an ID: the server may have
      // created the submission. Reconcile before sending another one.
      while (now() < deadline) {
        result.reconciles += 1;
        const ids = (await readHistory(account))?.filter((id) => !before.has(id)) ?? null;
        if (ids !== null && ids.length > 0) {
          result.submissionId = ids[ids.length - 1] ?? null;
          result.acceptedAt = now();
          break submit;
        }
        if (ids !== null) {
          result.retriesAfterReconcile += 1;
          break;
        }
        await sleep(Math.min(backoff, deadline - now()));
        backoff = Math.min(backoff * 2, 16_000);
      }
      await sleep(Math.min(backoff, deadline - now()));
      backoff = Math.min(backoff * 2, 16_000);
    }

    if (result.submissionId === null) {
      if (result.submitRequests >= maxSubmitAttempts && result.retries429 > 0) {
        result.outcome = 'rejected';
        result.refusedStatus = 429;
      }
      return result;
    }

    result.outcome = 'pending';
    let delay = pollMs;
    while (now() < deadline) {
      await sleep(Math.min(delay, deadline - now()));
      if (now() >= deadline) break;
      counters.status += 1;
      const response = await request(
        account.token,
        `/student/submissions/${result.submissionId}/status`,
      );
      if (response === null || response.status >= 500 || response.status === 429) {
        delay = Math.min(delay * 2, 16_000);
        continue;
      }
      if (!response.ok) {
        result.outcome = 'unknown';
        result.refusedStatus = response.status;
        break;
      }
      /** @type {{ status?: string, judgeVerdict?: string | null }} */
      let body;
      try {
        body = /** @type {{ status?: string, judgeVerdict?: string | null }} */ (
          await response.json()
        );
      } catch {
        // A body cut off mid-read: poll again rather than guess.
        delay = Math.min(delay * 2, 16_000);
        continue;
      }
      if (body.status === 'judged' || body.status === 'error') {
        result.outcome = body.status;
        result.judgeVerdict = body.judgeVerdict ?? null;
        result.finishedAt = now();
        break;
      }
      delay = pollMs;
    }
    return result;
  }

  // Baseline: what each account already has in the lab. The plan asks for a
  // fresh lab per run; this keeps an old submission from being taken for a
  // new one when reconciling, and the report flags a lab that was not fresh.
  const baselines = await Promise.all(
    accounts.map(async (account) => {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const ids = await readHistory(account, true);
        if (ids !== null) return new Set(ids);
        if (signal?.aborted) break;
        await sleep(500 * 2 ** attempt);
      }
      throw new Error(`Cannot read the lab ${labId} history of ${account.name} before the run.`);
    }),
  );

  startedAt = now();
  deadline = signal?.aborted ? startedAt : startedAt + deadlineMs;
  const results = await Promise.all(
    accounts.map((account, index) => runAccount(account, index, baselines[index] ?? new Set())),
  );

  // Final reconciliation per account, independent of what the HTTP responses
  // said: an account with two new IDs in the run lab is a duplicate.
  await Promise.all(
    accounts.map(async (account, index) => {
      const ids = await readHistory(account, true);
      const result = results[index];
      if (result !== undefined && ids !== null) {
        result.historyChecked = true;
        result.historyIds = ids.filter((id) => !baselines[index]?.has(id));
      }
    }),
  );

  const endedAt = now();

  /** @type {{ status: number | null, body: unknown } | null} */
  let serverSummary = null;
  if (observerToken !== undefined && observerToken !== '') {
    // Pad the window so a submission created at the first request is included.
    const from = new Date(startedAt - 60_000).toISOString();
    const response = await request(
      observerToken,
      `/ops/api/labs/${labId}/summary?from=${encodeURIComponent(from)}`,
      {},
      true,
    );
    let body = null;
    try {
      body = response === null ? null : await response.json();
    } catch {
      body = null;
    }
    serverSummary = { status: response?.status ?? null, body };
  }

  return {
    ...buildReport({ startedAt, endedAt, labId, baseUrl, results, counters, deadlineMs }),
    serverSummary,
    perAccount: results,
  };
}

/**
 * @param {{
 *   startedAt: number,
 *   endedAt: number,
 *   labId: number,
 *   baseUrl: string,
 *   results: AccountResult[],
 *   counters: { submit: number, status: number, history: number, http5xx: number, networkErrors: number },
 *   deadlineMs: number,
 * }} input
 */
export function buildReport({ startedAt, endedAt, labId, baseUrl, results, counters, deadlineMs }) {
  const firstRequests = results.flatMap((r) =>
    r.firstRequestAt === null ? [] : [r.firstRequestAt],
  );
  const firstRequestAt = firstRequests.length > 0 ? Math.min(...firstRequests) : null;
  const lastFirstRequestAt = firstRequests.length > 0 ? Math.max(...firstRequests) : null;

  const accepted = results.filter((r) => r.submissionId !== null);
  const judged = results.filter((r) => r.outcome === 'judged');
  const latencies = judged.flatMap((r) =>
    r.firstRequestAt !== null && r.finishedAt !== null ? [r.finishedAt - r.firstRequestAt] : [],
  );
  const finishes = results.flatMap((r) => (r.finishedAt === null ? [] : [r.finishedAt]));
  const pending = results.filter((r) => r.outcome === 'pending').length;

  /** @type {Record<string, number>} */
  const failedByStatus = {};
  for (const r of results) {
    if (r.outcome === 'judged') continue;
    const key = r.refusedStatus === null ? r.outcome : `${r.outcome}:${r.refusedStatus}`;
    failedByStatus[key] = (failedByStatus[key] ?? 0) + 1;
  }

  /** @type {Record<string, number>} */
  const verdicts = {};
  for (const r of judged) {
    const key = r.judgeVerdict ?? 'none';
    verdicts[key] = (verdicts[key] ?? 0) + 1;
  }

  const idOwners = new Map();
  for (const r of results) {
    for (const id of new Set([
      ...(r.submissionId === null ? [] : [r.submissionId]),
      ...r.historyIds,
    ])) {
      idOwners.set(id, (idOwners.get(id) ?? 0) + 1);
    }
  }
  const duplicateAccounts = results.filter((r) => r.historyIds.length > 1).map((r) => r.account);
  const sharedIds = [...idOwners].filter(([, owners]) => owners > 1).map(([id]) => id);
  const reconciledMissing = results
    .filter((r) => r.submissionId !== null && r.historyChecked && r.historyIds.length === 0)
    .map((r) => r.account);

  const retries429 = results.reduce((sum, r) => sum + r.retries429, 0);
  const retriesAfterReconcile = results.reduce((sum, r) => sum + r.retriesAfterReconcile, 0);

  return {
    baseUrl,
    labId,
    startedAt: new Date(startedAt).toISOString(),
    endedAt: new Date(endedAt).toISOString(),
    deadlineMs,
    deadlineReached: endedAt - startedAt >= deadlineMs,
    firstRequestAt: firstRequestAt === null ? null : new Date(firstRequestAt).toISOString(),
    lastFirstRequestAt:
      lastFirstRequestAt === null ? null : new Date(lastFirstRequestAt).toISOString(),
    sendWindowMs:
      firstRequestAt === null || lastFirstRequestAt === null
        ? null
        : lastFirstRequestAt - firstRequestAt,
    accounts: results.length,
    accepted: accepted.length,
    judged: judged.length,
    errored: results.filter((r) => r.outcome === 'error').length,
    pending,
    lost: results.length - accepted.length,
    duplicates: {
      accountsWithSeveralSubmissions: duplicateAccounts,
      idsSharedAcrossAccounts: sharedIds,
    },
    acceptedButMissingFromHistory: reconciledMissing,
    historyUnchecked: results.filter((r) => !r.historyChecked).map((r) => r.account),
    labNotFresh: results.filter((r) => r.preexistingIds.length > 0).map((r) => r.account),
    failedByStatus,
    verdicts,
    latencyMs: {
      p50: percentile(latencies, 50),
      p95: percentile(latencies, 95),
      max: latencies.length > 0 ? Math.max(...latencies) : null,
    },
    // Time until every accepted submission reached a terminal state.
    drainMs:
      firstRequestAt === null || finishes.length === 0 || pending > 0
        ? null
        : Math.max(...finishes) - firstRequestAt,
    requests: {
      submissions: counters.submit,
      submissionsBeyondFirst: counters.submit - firstRequests.length,
      retries429,
      retriesAfterReconcile,
      statusPolls: counters.status,
      historyReads: counters.history,
      http5xx: counters.http5xx,
      networkErrors: counters.networkErrors,
    },
  };
}
