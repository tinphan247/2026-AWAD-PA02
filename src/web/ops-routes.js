/**
 * Read-only observability routes (`/ops/*`) for admin, TA, and observer roles
 * (PA5_PLAN.md G1). Never exposes student source code, prompts, or secrets.
 */

import { sendProblem } from '../http/problem.js';
import { escapeHtml, layout, redirect, sendError, sendHtml } from './html.js';

/** @typedef {ReturnType<typeof import('./store.js').createWebStore>} WebStore */
/** @typedef {import('./store.js').User} User */

const ALLOWED_ROLES = new Set(['admin', 'ta', 'observer']);

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {unknown} body
 */
function sendJson(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

const TRACE_API_ROUTE = /^\/ops\/api\/traces\/(\d+)$/;
const TRACE_PAGE_ROUTE = /^\/ops\/traces\/(\d+)$/;

/**
 * @param {string | null} raw
 * @returns {number | null}
 */
function parseOptionalInt(raw) {
  if (raw === null || raw.trim() === '') return null;
  const num = Number(raw);
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

/**
 * @param {{ store: WebStore }} deps
 */
export function createOpsRoutes({ store }) {
  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @param {User | null} user
   * @param {URL} url
   * @returns {Promise<boolean>}
   */
  async function handle(req, res, user, url) {
    const path = url.pathname;
    if (path !== '/ops' && !path.startsWith('/ops/')) return false;

    const method = req.method ?? 'GET';
    const isApi = path.startsWith('/ops/api/');

    if (method !== 'GET' && method !== 'HEAD') {
      if (isApi) {
        sendProblem(res, 'method-not-allowed', 'This endpoint only supports GET.');
      } else {
        sendError(res, 405, 'Khu vực quan sát chỉ hỗ trợ GET.', { user });
      }
      return true;
    }

    if (user === null) {
      if (isApi) {
        sendProblem(res, 'unauthorized', 'Authentication required.');
      } else {
        redirect(res, '/');
      }
      return true;
    }

    if (!ALLOWED_ROLES.has(user.role)) {
      if (isApi) {
        sendProblem(res, 'forbidden', 'Only admin, TA, or observer may access ops endpoints.');
      } else {
        sendError(res, 403, 'Chỉ admin, trợ giảng hoặc observer được xem trang quan sát.', {
          user,
        });
      }
      return true;
    }

    const submissionId = parseOptionalInt(url.searchParams.get('submissionId'));
    const traceId = url.searchParams.get('traceId')?.trim() || null;
    const levelRaw = url.searchParams.get('level')?.trim() || null;
    const level =
      levelRaw === 'info' || levelRaw === 'warn' || levelRaw === 'error' ? levelRaw : null;

    const traceApiId = parseOptionalInt(TRACE_API_ROUTE.exec(path)?.[1] ?? null);
    if (traceApiId !== null) {
      const spans = await store.queryTraceSpans({ submissionId: traceApiId });
      const resolvedTraceId = spans[0]?.traceId ?? null;
      sendJson(res, 200, { submissionId: traceApiId, traceId: resolvedTraceId, spans });
      return true;
    }

    const tracePageId = parseOptionalInt(TRACE_PAGE_ROUTE.exec(path)?.[1] ?? null);
    if (tracePageId !== null) {
      const spans = await store.queryTraceSpans({ submissionId: tracePageId });
      const resolvedTraceId = spans[0]?.traceId ?? null;
      const minStart =
        spans.length > 0 ? Math.min(...spans.map((s) => Date.parse(s.startedAt))) : 0;
      const maxEnd = spans.length > 0 ? Math.max(...spans.map((s) => Date.parse(s.endedAt))) : 0;
      const totalSpanMs = Math.max(1, maxEnd - minStart);
      const traceRows =
        spans.length === 0
          ? '<tr><td colspan="6" class="muted">Chưa có trace span nào cho bài nộp này.</td></tr>'
          : spans
              .map((span) => {
                const offsetPct = Math.max(
                  0,
                  Math.min(100, ((Date.parse(span.startedAt) - minStart) / totalSpanMs) * 100),
                );
                const widthPct = Math.max(
                  1,
                  Math.min(100 - offsetPct, (span.durationMs / totalSpanMs) * 100),
                );
                const badgeClass =
                  span.status === 'ok'
                    ? 'pass'
                    : span.status === 'skipped'
                      ? 'pending'
                      : span.status === 'timeout'
                        ? 'unsure'
                        : 'violation';
                return `<tr>
                  <td><code>${escapeHtml(span.stage)}</code></td>
                  <td><span class="badge kind-ban">${escapeHtml(span.service)}</span></td>
                  <td>#${span.attempt}</td>
                  <td><span class="badge ${badgeClass}">${escapeHtml(span.status)}</span></td>
                  <td>
                    <div style="background:var(--color-neutral-bg); border-radius:4px; height:10px; position:relative; min-width:140px;">
                      <div style="position:absolute; left:${offsetPct.toFixed(1)}%; width:${widthPct.toFixed(1)}%; top:0; bottom:0; background:var(--color-primary-solid); border-radius:4px;"></div>
                    </div>
                    <div class="muted">${span.durationMs} ms</div>
                  </td>
                  <td><code>${escapeHtml(JSON.stringify(span.attributes))}</code></td>
                </tr>`;
              })
              .join('');

      const traceBody = `<div class="page-header">
          <div>
            <h1>Trace bài nộp #${tracePageId}</h1>
            <p class="page-meta">Trace ID: <code>${escapeHtml(resolvedTraceId ?? '—')}</code> · Tổng thời gian quan sát: ${spans.length > 0 ? totalSpanMs : 0} ms</p>
          </div>
          <div style="display:flex; gap:0.5rem;">
            <a class="btn btn-secondary" href="/ops/logs?submissionId=${tracePageId}">Xem Logs</a>
            <a class="btn btn-secondary" href="/ops/logs">← Log vận hành</a>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Stage</th><th>Dịch vụ</th><th>Attempt</th><th>Trạng thái</th><th>Waterfall</th><th>Chi tiết</th></tr>
            </thead>
            <tbody>${traceRows}</tbody>
          </table>
        </div>`;
      sendHtml(
        res,
        200,
        layout({ title: `Trace #${tracePageId}`, user, body: traceBody, wide: true }),
        {
          'cache-control': 'no-store',
        },
      );
      return true;
    }

    if (path === '/ops/api/logs') {
      const logs = await store.queryOpsLogs({ submissionId, traceId, level, limit: 200 });
      sendJson(res, 200, { logs });
      return true;
    }

    if (path === '/ops' || path === '/ops/logs') {
      const logs = await store.queryOpsLogs({ submissionId, traceId, level, limit: 200 });
      const rows =
        logs.length === 0
          ? '<tr><td colspan="7" class="muted">Chưa có log khớp bộ lọc.</td></tr>'
          : logs
              .map(
                (entry) => `<tr>
                  <td><code>${escapeHtml(entry.ts)}</code></td>
                  <td><span class="badge ${entry.level === 'error' ? 'violation' : entry.level === 'warn' ? 'unsure' : 'pass'}">${escapeHtml(entry.level)}</span></td>
                  <td><span class="badge kind-ban">${escapeHtml(entry.service)}</span></td>
                  <td><code>${escapeHtml(entry.event)}</code></td>
                  <td>${entry.submissionId === null ? '—' : `<a href="/ops/logs?submissionId=${entry.submissionId}">#${entry.submissionId}</a> · <a href="/ops/traces/${entry.submissionId}">Trace</a>`}</td>
                  <td>${entry.traceId === null ? '—' : `<a href="/ops/logs?traceId=${escapeHtml(entry.traceId)}"><code>${escapeHtml(entry.traceId.slice(0, 12))}</code></a>`}</td>
                  <td><code>${escapeHtml(JSON.stringify(entry.fields))}</code></td>
                </tr>`,
              )
              .join('');

      const body = `<div class="page-header">
          <div>
            <h1>Log vận hành (Chỉ đọc)</h1>
            <p class="page-meta">Liên kết web &amp; worker theo submissionId / traceId. Đã lọc bỏ secrets, PII và source code.</p>
          </div>
          <a class="btn btn-secondary" href="/ops/logs">Xóa bộ lọc</a>
        </div>
        <div class="card" style="margin-bottom: 1rem;">
          <form method="get" action="/ops/logs" style="display:flex; gap:0.75rem; flex-wrap:wrap; align-items:flex-end;">
            <div>
              <label for="submissionId">Submission ID</label>
              <input id="submissionId" name="submissionId" type="number" min="1" value="${submissionId ?? ''}" placeholder="vd: 12">
            </div>
            <div>
              <label for="traceId">Trace ID</label>
              <input id="traceId" name="traceId" type="text" value="${escapeHtml(traceId ?? '')}" placeholder="32 hex chars">
            </div>
            <div>
              <label for="level">Mức độ</label>
              <select id="level" name="level">
                <option value="">Tất cả</option>
                <option value="info"${level === 'info' ? ' selected' : ''}>info</option>
                <option value="warn"${level === 'warn' ? ' selected' : ''}>warn</option>
                <option value="error"${level === 'error' ? ' selected' : ''}>error</option>
              </select>
            </div>
            <button type="submit">Tra cứu</button>
          </form>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>Thời gian</th><th>Mức</th><th>Dịch vụ</th><th>Sự kiện</th><th>Bài nộp</th><th>Trace</th><th>Chi tiết</th></tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`;

      sendHtml(res, 200, layout({ title: 'Log vận hành', user, body, wide: true }), {
        'cache-control': 'no-store',
      });
      return true;
    }

    if (isApi) {
      sendProblem(res, 'not-found', 'No such ops endpoint.');
    } else {
      sendError(res, 404, 'Không tìm thấy trang quan sát.', { user });
    }
    return true;
  }

  return { handle };
}
