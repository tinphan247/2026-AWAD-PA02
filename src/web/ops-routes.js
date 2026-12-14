/**
 * Read-only observability routes (`/ops/*`) for admin, TA, and observer roles
 * (PA5_PLAN.md G1). Never exposes student source code, prompts, or secrets.
 */

import { sendProblem } from '../http/problem.js';
import { escapeHtml, layout, redirect, sendError, sendHtml } from './html.js';
import { resolveBuildSha } from '../obs/version.js';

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
const LAB_SUMMARY_API_ROUTE = /^\/ops\/api\/labs\/(\d+)\/summary$/;

/**
 * @param {'dashboard' | 'logs' | 'trace'} active
 * @returns {string}
 */
function opsNav(active) {
  return `<ul class="tabs" style="margin-bottom:1rem;">
    <li><a href="/ops/dashboard"${active === 'dashboard' ? ' aria-current="page"' : ''}>Dashboard</a></li>
    <li><a href="/ops/logs"${active === 'logs' ? ' aria-current="page"' : ''}>Log vận hành</a></li>
  </ul>`;
}

/**
 * @param {URLSearchParams} searchParams
 * @returns {{ from: string, to: string, windowKey: string }}
 */
function parseTimeWindow(searchParams) {
  const now = new Date();
  const windowKey = searchParams.get('window') ?? '1h';
  const fromParam = searchParams.get('from');
  const toParam = searchParams.get('to');
  if (
    fromParam &&
    toParam &&
    !Number.isNaN(Date.parse(fromParam)) &&
    !Number.isNaN(Date.parse(toParam))
  ) {
    return {
      from: new Date(fromParam).toISOString(),
      to: new Date(toParam).toISOString(),
      windowKey: 'custom',
    };
  }
  const minutes =
    windowKey === '15m' ? 15 : windowKey === '6h' ? 360 : windowKey === '24h' ? 1440 : 60;
  return {
    from: new Date(now.getTime() - minutes * 60_000).toISOString(),
    to: now.toISOString(),
    windowKey,
  };
}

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

    const labSummaryId = parseOptionalInt(LAB_SUMMARY_API_ROUTE.exec(path)?.[1] ?? null);
    if (labSummaryId !== null) {
      const fromRaw = url.searchParams.get('from');
      const toRaw = url.searchParams.get('to');
      const from =
        fromRaw && !Number.isNaN(Date.parse(fromRaw)) ? new Date(fromRaw).toISOString() : null;
      const to = toRaw && !Number.isNaN(Date.parse(toRaw)) ? new Date(toRaw).toISOString() : null;
      const summary = await store.queryLabSummary({ labId: labSummaryId, from, to });
      if (summary === null) {
        sendProblem(res, 'not-found', `Lab ${labSummaryId} was not found.`);
        return true;
      }
      sendJson(res, 200, summary);
      return true;
    }

    if (path === '/ops/api/slo') {
      const slo = await store.querySloStatus();
      sendJson(res, 200, { webBuildSha: resolveBuildSha(), ...slo });
      return true;
    }

    if (path === '/ops/api/dashboard') {
      const { from, to } = parseTimeWindow(url.searchParams);
      const labIdFilter = parseOptionalInt(url.searchParams.get('labId'));
      const data = await store.queryDashboard({ from, to, labId: labIdFilter });
      sendJson(res, 200, data);
      return true;
    }

    if (path === '/ops/dashboard') {
      const { from, to, windowKey } = parseTimeWindow(url.searchParams);
      const labIdFilter = parseOptionalInt(url.searchParams.get('labId'));
      const data = await store.queryDashboard({ from, to, labId: labIdFilter });
      const slo = await store.querySloStatus();
      const webSha = resolveBuildSha();
      const allLabs = await store.listLabs(null);
      const labOptions = allLabs
        .map(
          (l) =>
            `<option value="${l.id}"${labIdFilter === l.id ? ' selected' : ''}>#${l.id} · ${escapeHtml(l.title)}</option>`,
        )
        .join('');

      const modelRows =
        data.model.byModel.length === 0
          ? '<tr><td colspan="7" class="muted">Chưa có lệnh gọi model trong khoảng thời gian này.</td></tr>'
          : data.model.byModel
              .map(
                (/** @type {any} */ m) => `<tr>
                  <td>${escapeHtml(m.provider)}</td>
                  <td><code>${escapeHtml(m.model)}</code></td>
                  <td>${m.calls}</td>
                  <td>${m.answered}</td>
                  <td>${m.error} / ${m.timeout}</td>
                  <td>${m.tokensIn} / ${m.tokensOut}</td>
                  <td>$${m.costUsd.toFixed(6)}</td>
                </tr>`,
              )
              .join('');

      const labRows =
        data.quality.labs.length === 0
          ? '<tr><td colspan="6" class="muted">Chưa có lab nào.</td></tr>'
          : data.quality.labs
              .map(
                (/** @type {any} */ l) => `<tr>
                  <td>#${l.labId} · ${escapeHtml(l.title)}</td>
                  <td>${l.submissionsCount}</td>
                  <td>${l.distinctModelSubmissions}</td>
                  <td>${l.modelCalls}</td>
                  <td>$${l.spentUsd.toFixed(6)} / $${l.costCapUsd.toFixed(2)}</td>
                  <td>${l.capUsagePct.toFixed(1)}%</td>
                </tr>`,
              )
              .join('');

      const dashBody = `${opsNav('dashboard')}
        <div class="page-header">
          <div>
            <h1>Dashboard vận hành (Chỉ đọc)</h1>
            <p class="page-meta">Khoảng: <code>${escapeHtml(from)}</code> → <code>${escapeHtml(to)}</code></p>
          </div>
          <a class="btn btn-secondary" href="/ops/api/dashboard?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${labIdFilter ? `&labId=${labIdFilter}` : ''}">JSON API</a>
        </div>
        <div class="card" style="margin-bottom:1rem;">
          <form method="get" action="/ops/dashboard" style="display:flex; gap:0.75rem; flex-wrap:wrap; align-items:flex-end;">
            <div>
              <label for="window">Khoảng thời gian</label>
              <select id="window" name="window">
                <option value="15m"${windowKey === '15m' ? ' selected' : ''}>15 phút</option>
                <option value="1h"${windowKey === '1h' ? ' selected' : ''}>1 giờ</option>
                <option value="6h"${windowKey === '6h' ? ' selected' : ''}>6 giờ</option>
                <option value="24h"${windowKey === '24h' ? ' selected' : ''}>24 giờ</option>
              </select>
            </div>
            <div>
              <label for="labId">Lab</label>
              <select id="labId" name="labId">
                <option value="">Tất cả lab</option>
                ${labOptions}
              </select>
            </div>
            <button type="submit">Lọc</button>
          </form>
        </div>

        <h2>1. HTTP Traffic &amp; Lỗi</h2>
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Tổng request</div><div class="kpi-value">${data.http.totalRequests}</div></div>
          <div class="kpi-card"><div class="kpi-label">Tốc độ (req/phút)</div><div class="kpi-value">${data.http.rpm}</div></div>
          <div class="kpi-card"><div class="kpi-label">Lỗi 4xx / 5xx</div><div class="kpi-value">${data.http.err4xx} / ${data.http.err5xx}</div></div>
          <div class="kpi-card"><div class="kpi-label">Độ trễ TB / Max</div><div class="kpi-value">${data.http.avgLatencyMs} / ${data.http.maxLatencyMs} ms</div></div>
        </div>

        <h2>2. Hàng đợi &amp; Độ trễ Judge / E2E</h2>
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Job chờ / đang chấm / lỗi</div><div class="kpi-value">${data.queue.queuedCount} / ${data.queue.claimedCount} / ${data.queue.failedCount}</div></div>
          <div class="kpi-card"><div class="kpi-label">Job chờ cũ nhất</div><div class="kpi-value">${data.queue.oldestQueuedAgeSec} s</div></div>
          <div class="kpi-card"><div class="kpi-label">Judge p50 / p95</div><div class="kpi-value">${data.latency.judgeMs.p50} / ${data.latency.judgeMs.p95} ms</div></div>
          <div class="kpi-card"><div class="kpi-label">E2E p50 / p95</div><div class="kpi-value">${data.latency.e2eMs.p50} / ${data.latency.e2eMs.p95} ms</div></div>
        </div>

        <h2>3. Model Calls &amp; Chất lượng</h2>
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Tổng calls (OK / Err / Timeout)</div><div class="kpi-value">${data.model.totalCalls} (${data.model.answeredCalls}/${data.model.errorCalls}/${data.model.timeoutCalls})</div></div>
          <div class="kpi-card"><div class="kpi-label">Model p50 / p95</div><div class="kpi-value">${data.model.latencyP50Ms} / ${data.model.latencyP95Ms} ms</div></div>
          <div class="kpi-card"><div class="kpi-label">Tỷ lệ unsure</div><div class="kpi-value">${(data.quality.unsureRate * 100).toFixed(1)}% (${data.quality.unsureVerdicts}/${data.quality.totalVerdicts})</div></div>
          <div class="kpi-card"><div class="kpi-label">Số bài đã gọi model</div><div class="kpi-value">${data.quality.distinctModelSubmissions}</div></div>
        </div>

        <div class="table-wrap" style="margin-bottom:1rem;">
          <table>
            <thead><tr><th>Provider</th><th>Model</th><th>Calls</th><th>Answered</th><th>Error / Timeout</th><th>Tokens (In/Out)</th><th>Chi phí</th></tr></thead>
            <tbody>${modelRows}</tbody>
          </table>
        </div>

        <h2>4. Chi phí từng Lab so với trần</h2>
        <div class="table-wrap" style="margin-bottom:1rem;">
          <table>
            <thead><tr><th>Lab</th><th>Bài nộp</th><th>Bài gọi model</th><th>Model calls</th><th>Đã chi / Trần</th><th>% Trần</th></tr></thead>
            <tbody>${labRows}</tbody>
          </table>
        </div>

        <h2>5. SLO (15 phút: ≥ 95% xong trong 60s) &amp; Phiên bản</h2>
        <div class="kpi-grid">
          <div class="kpi-card"><div class="kpi-label">Trạng thái SLO</div><div class="kpi-value"><span class="badge ${slo.current.status === 'ok' ? 'pass' : slo.current.status === 'breached' ? 'violation' : 'pending'}">${escapeHtml(slo.current.status)}</span></div></div>
          <div class="kpi-card"><div class="kpi-label">Tỷ lệ đạt (SLI)</div><div class="kpi-value">${slo.current.sliRatio === null ? 'Thiếu dữ liệu' : `${(slo.current.sliRatio * 100).toFixed(1)}% (${slo.current.goodCount}/${slo.current.eligibleCount})`}</div></div>
          <div class="kpi-card"><div class="kpi-label">Web Build SHA</div><div class="kpi-value"><code>${escapeHtml(webSha)}</code></div></div>
        </div>
        <div class="table-wrap" style="margin-bottom:1rem;">
          <table>
            <thead><tr><th>Instance</th><th>Dịch vụ</th><th>Build SHA</th><th>Seen at</th></tr></thead>
            <tbody>${
              slo.heartbeats.length === 0
                ? '<tr><td colspan="4" class="muted">Chưa có heartbeat từ worker.</td></tr>'
                : slo.heartbeats
                    .map(
                      (/** @type {any} */ h) =>
                        `<tr><td><code>${escapeHtml(h.instanceId)}</code></td><td>${escapeHtml(h.service)}</td><td><code>${escapeHtml(h.buildSha)}</code></td><td><code>${escapeHtml(h.seenAt)}</code></td></tr>`,
                    )
                    .join('')
            }</tbody>
          </table>
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>SLO Alert</th><th>Trạng thái</th><th>SLI</th><th>Mẫu</th><th>Fired at</th><th>Resolved at</th></tr></thead>
            <tbody>${
              slo.alerts.length === 0
                ? '<tr><td colspan="6" class="muted">Chưa có cảnh báo nào được kích hoạt.</td></tr>'
                : slo.alerts
                    .map(
                      (/** @type {any} */ a) =>
                        `<tr><td><code>${escapeHtml(a.sloName)}</code></td><td><span class="badge ${a.state === 'firing' ? 'violation' : 'pass'}">${escapeHtml(a.state)}</span></td><td>${(a.sliRatio * 100).toFixed(1)}%</td><td>${a.goodCount}/${a.eligibleCount}</td><td><code>${escapeHtml(a.firedAt)}</code></td><td><code>${escapeHtml(a.resolvedAt ?? '—')}</code></td></tr>`,
                    )
                    .join('')
            }</tbody>
          </table>
        </div>`;

      sendHtml(
        res,
        200,
        layout({ title: 'Dashboard vận hành', user, body: dashBody, wide: true }),
        {
          'cache-control': 'no-store',
        },
      );
      return true;
    }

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
      const logs = await store.queryOpsLogs({ submissionId, traceId, level });
      sendJson(res, 200, { logs });
      return true;
    }

    if (path === '/ops' || path === '/ops/logs') {
      const logs = await store.queryOpsLogs({ submissionId, traceId, level });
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

      const body = `${opsNav('logs')}<div class="page-header">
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
