/**
 * The PA#2 HTTP application.
 *
 * `createApp()` is the seam the contract tests use:
 *
 *   createApp({ seed, repo?, hooks: { beforeCreate }, clock })
 *     → { handler, testing }
 *
 * See the comment at the top of test/contract/helpers.js.
 */

import { handleSubmission } from './domain/submissions.js';
import { INTERNAL_DETAIL, sendProblem } from './http/problem.js';
import { createMemoryRepo } from './repo/memory.js';
import { createWebRoutes } from './web/routes.js';
import { createWebStore } from './web/store.js';

const SUBMISSIONS_ROUTE = /^\/v1\/labs\/([^/]+)\/submissions$/;

/**
 * Send a plain JSON response (non-`/v1` paths only).
 *
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 * @returns {void}
 */
function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

/**
 * Create the PA#2 HTTP application.
 *
 * @param {{
 *   seed?: import('./repo/memory.js').Seed,
 *   repo?: ReturnType<typeof createMemoryRepo>,
 *   hooks?: import('./domain/submissions.js').Hooks,
 *   clock?: import('./domain/submissions.js').Clock,
 *   webStore?: ReturnType<typeof createWebStore>,
 *   logger?: ReturnType<typeof import('./obs/logger.js').createLogger> | null,
 *   tracer?: ReturnType<typeof import('./obs/trace.js').createTraceRecorder> | null,
 *   metrics?: ReturnType<typeof import('./obs/http-metrics.js').createHttpMetricsCollector> | null,
 *   db?: import('./repo/db.js').Db | null,
 * }} [options]
 * @returns {{
 *   handler: import('node:http').RequestListener,
 *   testing: {
 *     submissionCount: (filter?: { studentId?: number, labId?: number }) => number,
 *     failNextCreate: () => void,
 *     unenroll: (studentId: number, classId: number) => void,
 *     expireToken: (token: string) => void,
 *     webStore: ReturnType<typeof createWebStore>,
 *   },
 * }}
 */
export function createApp({
  seed,
  repo,
  hooks = {},
  clock,
  webStore,
  logger = null,
  tracer = null,
  metrics = null,
} = {}) {
  const store = repo ?? createMemoryRepo({ seed });
  const serverClock = clock ?? { now: () => new Date() };
  const pa3Store = webStore ?? createWebStore();
  const web = createWebRoutes({ store: pa3Store, clock: serverClock, logger, tracer });

  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @returns {Promise<void>}
   */
  async function route(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const pathname = url.pathname;

    if (req.method === 'GET' && pathname === '/health') {
      sendJson(res, 200, { status: 'ok' });
      return;
    }

    // The PA#3 UI. It returns false for `/v1`, which stays on the PA#2
    // contract below.
    if (await web.handle(req, res)) return;

    // Step 1 — route and method, before authentication.
    const match = SUBMISSIONS_ROUTE.exec(pathname);
    if (match !== null) {
      if (req.method !== 'POST') {
        sendProblem(res, 'method-not-allowed', 'This path only supports POST.');
        return;
      }

      await handleSubmission(req, res, {
        repo: store,
        hooks,
        clock: serverClock,
        labIdRaw: match[1] ?? '',
      });
      return;
    }

    if (pathname === '/v1' || pathname.startsWith('/v1/')) {
      sendProblem(res, 'not-found', 'No such endpoint.');
      return;
    }

    sendJson(res, 404, { error: 'not found' });
  }

  /** @type {import('node:http').RequestListener} */
  const handler = (req, res) => {
    const startedAtMs = metrics !== null ? Date.now() : 0;
    if (metrics !== null) {
      res.once('finish', () => {
        const pathname = new URL(req.url ?? '/', 'http://localhost').pathname;
        metrics.record({
          method: req.method ?? 'GET',
          pathname,
          statusCode: res.statusCode,
          durationMs: Date.now() - startedAtMs,
        });
      });
    }
    route(req, res).catch(() => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      sendProblem(res, 'internal', INTERNAL_DETAIL);
    });
  };

  return {
    handler,
    testing: {
      submissionCount: (filter) => store.countSubmissions(filter),
      failNextCreate: () => store.failNextCreate(),
      unenroll: (studentId, classId) => store.unenroll(studentId, classId),
      expireToken: (token) => store.expireToken(token),
      webStore: pa3Store,
    },
  };
}
