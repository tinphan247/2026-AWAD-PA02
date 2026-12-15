/**
 * Server-rendered routes for the PA#3 flow (criterion 1).
 *
 *   GET  /                      login or role home
 *   POST /login, POST /logout   session cookie
 *   GET  /ta                    TA's labs
 *   GET  /ta/labs/new           lab form
 *   POST /ta/labs               create a lab (multi-file test upload)
 *   GET  /ta/labs/:id/review    review queue + all-verdicts tab
 *   GET  /ta/submissions/:id    one submission: source, verdicts, TA decision
 *   POST /ta/labs/:id/publish   publish lab results (FAQ-12)
 *   POST /ta/verdicts/:id       TA decision
 *   GET  /student               student's labs
 *   GET  /student/labs/:id      statement, constraints, deductions, submit
 *   POST /student/labs/:id/submit
 *   GET  /student/submissions/:id
 *
 * The API under `/v1` is untouched: `handle()` returns false for it so
 * `src/app.js` keeps the PA#2 contract.
 */

import { pairTestFiles, parseConstraintLines } from '../domain/labs.js';
import { parseEvidenceLines, selectReviewQueue, validateDecision } from '../domain/review.js';
import { publishedScore, removed } from '../domain/appeals.js';
import { studentAppeals, appealList, taAppeals } from './appeal-views.js';
import { summarizeLabCost } from '../model/cost.js';
import { newTraceId, runWithLogContext } from '../obs/logger.js';
import { clearCookie, parseCookies, readForm, serializeCookie, SESSION_COOKIE } from './form.js';
import { escapeHtml, layout, redirect, renderCppLines, sendError, sendHtml } from './html.js';
import { createOpsRoutes } from './ops-routes.js';
import { workspaceScriptHash } from './workspace-client.js';
import { handleResults } from './results-api.js';
import { markingAccounts } from './marking.js';

/** @typedef {ReturnType<typeof import('./store.js').createWebStore>} WebStore */
/** @typedef {import('./store.js').Submission} Submission */
/** @typedef {import('../domain/review.js').Verdict} Verdict */

const REVIEW_ROUTE = /^\/ta\/labs\/(\d+)\/review$/;
const PUBLISH_ROUTE = /^\/ta\/labs\/(\d+)\/publish$/;
const TA_VERDICT_ROUTE = /^\/ta\/verdicts\/(\d+)$/;
const TA_SUBMISSION_ROUTE = /^\/ta\/submissions\/(\d+)$/;
const STUDENT_LAB_ROUTE = /^\/student\/labs\/(\d+)$/;
const STUDENT_SUBMIT_ROUTE = /^\/student\/labs\/(\d+)\/submit$/;
const STUDENT_SUBMISSION_ROUTE = /^\/student\/submissions\/(\d+)$/;

const MAX_SOURCE_BYTES = 64 * 1024;

/**
 * @param {string} path
 * @param {RegExp} pattern
 * @returns {number | null}
 */
function idFrom(path, pattern) {
  const match = pattern.exec(path);
  if (match === null) return null;
  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * @param {string} filename
 * @returns {string}
 */
function basename(filename) {
  const parts = filename.split(/[\\/]/);
  return parts[parts.length - 1] ?? filename;
}

/**
 * Parse a lab deadline from the form. `<input type="datetime-local">` sends a
 * wall-clock string without a timezone offset, which we interpret as Vietnam
 * time (+07:00) rather than the server's local/UTC zone.
 *
 * @param {string} raw
 * @returns {Date | undefined | null} `undefined` when empty, `null` when invalid
 */
function parseLabDeadline(raw) {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return undefined;
  const withZone = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(trimmed)
    ? `${trimmed}+07:00`
    : trimmed;
  const parsed = new Date(withZone);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const labDeadlineFormat = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'Asia/Ho_Chi_Minh',
});

/**
 * @param {string} iso
 * @returns {string}
 */
function formatDeadlineTime(iso) {
  const deadline = new Date(iso);
  const label = Number.isNaN(deadline.getTime()) ? iso : labDeadlineFormat.format(deadline);
  return `<time datetime="${escapeHtml(iso)}">${escapeHtml(label)}</time>`;
}

/**
 * @param {import('../domain/labs.js').Lab} lab
 * @param {'strong' | 'h1'} [titleTag]
 */
function renderLabInfo(lab, titleTag = 'strong') {
  return `<${titleTag} class="workspace-lab-title" title="${escapeHtml(lab.title)}">${escapeHtml(lab.title)}</${titleTag}>
    <span class="workspace-lab-meta">Lớp #${lab.classId} · Hạn nộp ${formatDeadlineTime(lab.deadlineAt)}</span>`;
}

/**
 * @param {{
 *   store: WebStore,
 *   clock?: { now: () => Date },
 *   logger?: ReturnType<typeof import('../obs/logger.js').createLogger> | null,
 *   tracer?: ReturnType<typeof import('../obs/trace.js').createTraceRecorder> | null,
 * }} deps
 */
export function createWebRoutes({
  store,
  clock = { now: () => new Date() },
  logger = null,
  tracer = null,
}) {
  const ops = createOpsRoutes({ store });
  const accounts = markingAccounts(process.env.MARKING_ACCOUNTS);

  /** @param {string} token */
  function signedInUser(token) {
    const key = accounts === null ? token : accounts.get(token);
    return key ? store.findUserByToken(key) : null;
  }

  /**
   * @param {import('node:http').IncomingMessage} req
   * @returns {Promise<import('./store.js').User | null>}
   */
  async function currentUser(req) {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (token === undefined || token.length === 0) return null;
    return signedInUser(token);
  }

  /**
   * @param {import('./store.js').User} user
   * @param {import('../domain/labs.js').Lab} lab
   * @returns {boolean}
   */
  function canAccessLab(user, lab) {
    if (user.role === 'admin') return true;
    return lab.classId === user.classId;
  }

  /**
   * @param {import('node:http').ServerResponse} res
   * @param {string | null} error
   * @returns {void}
   */
  function renderLogin(res, error = null) {
    const demoTokens = [
      'admin-token',
      'ta1-token',
      'ta2-token',
      'sv1-token',
      'sv2-token',
      'sv3-token',
    ];
    const chips = demoTokens
      .map(
        (token) =>
          `<button type="button" class="token-chip" data-fill-token="${token}">${token}</button>`,
      )
      .join('');

    const body = `<div class="login-shell">
      <div class="card card-teal">
        <h1>Đăng nhập LeeTKOB</h1>
        <p class="page-meta">Hệ thống nộp bài C++ và soát constraint tự động.</p>
        ${error === null ? '' : `<div class="error" role="alert">${escapeHtml(error)}</div>`}
        <form method="post" action="/login">
          <label for="token">Token đăng nhập</label>
          <input id="token" type="${accounts ? 'password' : 'text'}" name="token" autocomplete="off" placeholder="Nhập token đăng nhập" required>
          <div style="margin-top: 1rem;">
            <button type="submit" style="width: 100%;">Đăng nhập</button>
          </div>
        </form>
        ${
          accounts
            ? ''
            : `<div style="margin-top: 1.25rem; padding-top: 1rem; border-top: 1px solid var(--color-border);">
          <p class="muted" style="margin: 0 0 0.4rem;">Tài khoản demo (PA3.md) — bấm để điền nhanh:</p>
          <div class="token-chips">${chips}</div>
        </div>`
        }
      </div>
    </div>`;
    sendHtml(res, error === null ? 200 : 401, layout({ title: 'Đăng nhập', body }), {
      'cache-control': 'no-store',
    });
  }

  /**
   * @param {import('node:http').ServerResponse} res
   * @param {import('./store.js').User} user
   * @returns {Promise<void>}
   */
  async function renderTaHome(res, user) {
    const labs = await store.listLabs(user.classId);
    const publishedCount = labs.filter((lab) => lab.publishedAt !== null).length;
    const totalTests = labs.reduce((acc, lab) => acc + lab.tests.length, 0);

    const kpis = `<div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Tổng số lab</div><div class="kpi-value">${labs.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">Đã công bố</div><div class="kpi-value">${publishedCount}</div></div>
      <div class="kpi-card"><div class="kpi-label">Tổng bộ test</div><div class="kpi-value">${totalTests}</div></div>
    </div>`;

    const rows =
      labs.length === 0
        ? '<div class="card"><p class="muted" style="margin:0;">Chưa có lab nào. Tạo lab đầu tiên để bắt đầu.</p></div>'
        : `<div class="table-wrap"><table><thead><tr><th>#</th><th>Tiêu đề</th><th>Trạng thái</th><th>Constraint</th><th>Test</th><th>Hành động</th></tr></thead><tbody>
          ${labs
            .map(
              (lab) => `<tr>
                <td><strong>#${lab.id}</strong></td>
                <td>${escapeHtml(lab.title)}</td>
                <td>${
                  lab.publishedAt !== null
                    ? '<span class="badge pass">Đã công bố</span>'
                    : '<span class="badge pending">Chưa công bố</span>'
                }</td>
                <td>${lab.constraints.length}</td>
                <td>${lab.tests.length}</td>
                <td><a class="btn btn-secondary btn-sm" href="/ta/labs/${lab.id}/review">Review</a></td>
              </tr>`,
            )
            .join('')}
          </tbody></table></div>`;

    const body = `<div class="page-header">
        <div>
          <h1>Trang trợ giảng</h1>
          <p class="page-meta">Quản lý lab, duyệt review queue và công bố kết quả cho lớp.</p>
        </div>
        <a class="btn btn-primary" href="/ta/labs/new">+ Tạo lab mới</a>
      </div>
      ${kpis}
      ${rows}`;
    sendHtml(res, 200, layout({ title: 'Trợ giảng', user, body }));
  }

  /**
   * @param {import('node:http').ServerResponse} res
   * @param {import('./store.js').User} user
   * @returns {void}
   */
  function renderLabForm(res, user) {
    const body = `<div class="page-header">
        <div>
          <h1>Tạo lab mới</h1>
          <p class="page-meta">Thiết lập đề bài, các ràng buộc code (constraint) và bộ test chấm tự động.</p>
        </div>
        <a class="btn btn-secondary" href="/ta">← Danh sách lab</a>
      </div>
      <div class="card">
        <form method="post" action="/ta/labs" enctype="multipart/form-data">
          <label for="title">Tiêu đề</label>
          <input id="title" type="text" name="title" placeholder="Ví dụ: Lab 01 — Sắp xếp mảng" required>

          <label for="statement">Đề bài</label>
          <textarea id="statement" name="statement" placeholder="Mô tả yêu cầu bài toán, input/output..." required></textarea>

          <label for="constraints">Constraint — mỗi dòng <code>text | deduction</code></label>
          <textarea id="constraints" name="constraints" class="code-editor" style="min-height: 8rem;" required
            placeholder="Do not call \`std::sort\`. | 5&#10;Dùng thuật toán ổn định. | 3"></textarea>

          <label for="deadline">Hạn nộp (giờ Việt Nam UTC+7, tùy chọn, mặc định +24 giờ)</label>
          <input id="deadline" type="datetime-local" name="deadline">

          <label for="tests">Test — chọn nhiều file <code>NN.in</code> và <code>NN.out</code> cùng lúc</label>
          <input id="tests" type="file" name="tests" multiple required>
          <p id="tests-summary" class="muted" style="margin: 0.35rem 0 0;">Chưa chọn file nào</p>

          <div style="margin-top: 1.25rem; display: flex; gap: 0.75rem;">
            <button type="submit">Tạo lab</button>
            <a class="btn btn-secondary" href="/ta">Hủy</a>
          </div>
        </form>
      </div>`;
    sendHtml(res, 200, layout({ title: 'Tạo lab', user, body }));
  }

  /**
   * @param {Verdict | null} verdict
   * @returns {string}
   */
  function verdictBadge(verdict) {
    if (verdict === null) return '<span class="badge pending">chưa có</span>';
    return `<span class="badge ${verdict.verdict}">${verdict.verdict}</span>`;
  }

  /**
   * @param {Verdict | null} verdict
   * @returns {string}
   */
  function evidenceList(verdict) {
    if (verdict === null || verdict.evidence.length === 0) return '<span class="muted">—</span>';
    return `<ul class="evidence-list">${verdict.evidence
      .map(
        (line) =>
          `<li class="evidence-item"><span class="evidence-line">dòng ${line.line}:</span> <code>${escapeHtml(line.text)}</code></li>`,
      )
      .join('')}</ul>`;
  }

  /**
   * @param {Verdict} verdict
   * @param {string | null} [returnTo] a `/ta/submissions/:id` path to come back to
   * @returns {string}
   */
  function decisionCell(verdict, returnTo = null) {
    if (verdict.taDecision !== null) {
      return `<span class="badge ${verdict.taDecision}">TA: ${verdict.taDecision}</span>`;
    }
    return `<form class="decision-form" method="post" action="/ta/verdicts/${verdict.id}">
      ${returnTo === null ? '' : `<input type="hidden" name="next" value="${escapeHtml(returnTo)}">`}
      <select name="decision" aria-label="Quyết định của người duyệt">
        <option value="pass">pass</option>
        <option value="violation">violation</option>
      </select>
      <textarea name="evidence" aria-label="Bằng chứng theo mẫu số dòng và đoạn mã" placeholder="12|sort(a);"></textarea>
      <input name="reason" aria-label="Lý do xác nhận" placeholder="Lý do xác nhận vi phạm">
      <button type="submit" class="btn-sm">Lưu</button>
    </form>`;
  }

  /**
   * @param {import('node:http').ServerResponse} res
   * @param {import('./store.js').User} user
   * @param {import('../domain/labs.js').Lab} lab
   * @param {'queue' | 'all'} tab
   * @returns {Promise<void>}
   */
  async function renderReview(res, user, lab, tab) {
    const submissions = (await store.listSubmissions({ labId: lab.id })).filter(
      (submission) => submission.counted,
    );
    const allVerdicts = await store.listVerdictsForLab(lab.id);
    const queueIds = new Set(
      selectReviewQueue(allVerdicts, { seed: lab.sampleSeed }).map((verdict) => verdict.id),
    );

    /** @type {string[]} */
    const rows = [];
    for (const submission of submissions) {
      const student = store.findUser(submission.studentId);
      const verdicts = await store.listVerdictsForSubmission(submission.id);
      let anchored = false;

      for (const constraint of lab.constraints) {
        const verdict = verdicts.find((entry) => entry.constraintId === constraint.id) ?? null;
        const inQueue = verdict !== null && queueIds.has(verdict.id);
        if (tab === 'queue' && !inQueue) continue;

        const sampleNote =
          verdict !== null && verdict.verdict === 'pass' && !inQueue
            ? '<div class="muted" style="margin-top:0.25rem;">không vào mẫu review 10%</div>'
            : '';

        const anchor = anchored ? '' : ` id="s${submission.id}"`;
        anchored = true;
        rows.push(`<tr${anchor}>
          <td><a href="/ta/submissions/${submission.id}?tab=${tab}">#${submission.id}</a></td>
          <td>${escapeHtml(student?.name ?? `user ${submission.studentId}`)}</td>
          <td>${escapeHtml(constraint.text)}<div class="muted">trừ ${constraint.deduction}</div></td>
          <td>${verdictBadge(verdict)}${sampleNote}</td>
          <td>${evidenceList(verdict)}${
            verdict?.unsureReason === null || verdict === null
              ? ''
              : `<div class="muted" style="margin-top:0.25rem;">unsure: ${escapeHtml(verdict.unsureReason)}</div>`
          }</td>
          <td>${verdict === null ? '—' : lab.publishedAt ? (verdict.taDecision ?? '—') : decisionCell(verdict)}</td>
        </tr>`);
      }
    }

    const calls = await store.listModelCalls(lab.id);
    const cost = summarizeLabCost(
      calls.map((call) => ({
        tokensIn: call.tokensIn,
        tokensOut: call.tokensOut,
        costUsd: call.costUsd,
      })),
    );

    const publishBlock =
      lab.publishedAt !== null
        ? `<span class="badge pass">Đã công bố (${escapeHtml(lab.publishedAt)})</span>`
        : `<form method="post" action="/ta/labs/${lab.id}/publish" style="margin:0;">
             <button type="submit" class="btn-accent">Công bố kết quả</button>
           </form>`;

    const pendingCount = allVerdicts.filter(
      (verdict) => queueIds.has(verdict.id) && verdict.taDecision === null,
    ).length;

    const kpis = `<div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Bài được tính</div><div class="kpi-value">${submissions.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">Chờ TA duyệt</div><div class="kpi-value">${
        pendingCount === 0
          ? '<span class="badge pass">Sẵn sàng công bố</span>'
          : `${pendingCount} mục`
      }</div></div>
      <div class="kpi-card"><div class="kpi-label">Bộ test</div><div class="kpi-value">${lab.tests.length}</div></div>
      <div class="kpi-card"><div class="kpi-label">Model calls</div><div class="kpi-value">${cost.calls}</div></div>
      <div class="kpi-card"><div class="kpi-label">Chi phí (USD)</div><div class="kpi-value">$${cost.costUsd.toFixed(6)}</div></div>
    </div>`;

    const body = `<div class="page-header">
        <div>
          <h1>${escapeHtml(lab.title)}</h1>
          <p class="page-meta">Lab #${lab.id} · lớp ${lab.classId} · hạn nộp ${formatDeadlineTime(lab.deadlineAt)}</p>
        </div>
        <div style="display:flex; gap:0.75rem; align-items:center; flex-wrap:wrap;">
          ${publishBlock}
          <a class="btn btn-secondary" href="/ta">← Danh sách lab</a>
        </div>
      </div>
      ${kpis}
      ${lab.publishedAt && user.role === 'ta' ? appealList(await store.listLabAppeals(lab.id)) : ''}
      <ul class="tabs">
        <li><a href="?tab=queue" ${tab === 'queue' ? 'aria-current="page"' : ''}>Review queue</a></li>
        <li><a href="?tab=all" ${tab === 'all' ? 'aria-current="page"' : ''}>Tất cả verdict</a></li>
      </ul>
      ${
        rows.length === 0
          ? '<div class="card"><p class="muted" style="margin:0;">Chưa có verdict nào trong tab này.</p></div>'
          : `<div class="table-wrap"><table><thead><tr><th>Bài</th><th>Sinh viên</th><th>Constraint</th>
             <th>Verdict</th><th>Evidence</th><th>TA</th></tr></thead>
             <tbody>${rows.join('')}</tbody></table></div>`
      }
      <p class="muted">Model calls: ${cost.calls} · token vào ${cost.tokensIn} ·
        token ra ${cost.tokensOut} · list price $${cost.costUsd.toFixed(6)}</p>`;

    sendHtml(res, 200, layout({ title: lab.title, user, body }));
  }

  /**
   * @param {import('node:http').ServerResponse} res
   * @param {import('./store.js').User} user
   * @returns {Promise<void>}
   */
  async function renderStudentHome(res, user) {
    const labs = await store.listLabs(user.classId);
    const rows =
      labs.length === 0
        ? '<div class="card"><p class="muted" style="margin:0;">Chưa có lab nào.</p></div>'
        : `<div class="table-wrap"><table><thead><tr><th>#</th><th>Tiêu đề</th><th>Constraint</th><th>Hạn nộp</th><th>Hành động</th></tr></thead><tbody>
          ${labs
            .map(
              (lab) => `<tr>
                <td><strong>#${lab.id}</strong></td>
                <td>${escapeHtml(lab.title)}</td>
                <td>${lab.constraints.length}</td>
                <td class="muted">${formatDeadlineTime(lab.deadlineAt)}</td>
                <td><a class="btn btn-primary btn-sm" href="/student/labs/${lab.id}">Mở</a></td>
              </tr>`,
            )
            .join('')}
          </tbody></table></div>`;
    const body = `<div class="page-header">
        <div>
          <h1>Lab của lớp</h1>
          <p class="page-meta">Chọn lab để xem đề bài, các ràng buộc và nộp mã nguồn C++.</p>
        </div>
      </div>
      ${rows}`;
    sendHtml(res, 200, layout({ title: 'Sinh viên', user, body }));
  }

  /**
   * @param {import('node:http').ServerResponse} res
   * @param {import('./store.js').User} user
   * @param {import('../domain/labs.js').Lab} lab
   * @returns {Promise<void>}
   */
  async function renderStudentLab(res, user, lab) {
    const submissions = await store.listStudentHistory(lab.id, user.id);
    // Only the first row opens automatically. Older previews use the same
    // owner-checked detail page as the standalone view, on demand.
    const latest = submissions[0] ? await store.findSubmission(submissions[0].id) : null;
    const preview = latest ? await studentSubmissionDetails(lab, latest) : '';

    const constraintRows = lab.constraints
      .map(
        (constraint) => `<tr>
          <td>${escapeHtml(constraint.text)}</td>
          <td><strong>trừ ${constraint.deduction}</strong></td>
        </tr>`,
      )
      .join('');

    const submissionListRows =
      submissions.length === 0
        ? '<p class="muted">Chưa có bài nộp nào cho lab này.</p>'
        : `<table><thead><tr><th>Bài</th><th>Trạng thái</th><th>Ngôn ngữ</th><th>Test</th><th>Dung lượng</th></tr></thead><tbody>
          ${submissions
            .map((sub) => {
              const testSummary = sub.testCount === 0 ? '—' : `${sub.passed}/${sub.testCount} AC`;
              const label = `#${sub.id} · ${sub.status}`;
              return `<tr class="lc-sub-row" data-sub-id="${sub.id}" data-sub-label="${escapeHtml(label)}">
                <td><a href="/student/submissions/${sub.id}"><strong>#${sub.id}</strong></a>${sub.counted ? '' : ' <span class="muted">(cũ)</span>'}<div class="muted" style="font-size:0.78rem;">${escapeHtml(sub.submittedAt)}</div></td>
                <td><span class="badge ${sub.status === 'judged' ? 'pass' : 'pending'}">${escapeHtml(sub.status)}</span></td>
                <td><span class="badge kind-ban">C++</span></td>
                <td>${escapeHtml(testSummary)}</td>
                <td>${sub.sourceBytes} B</td>
              </tr>`;
            })
            .join('')}
          </tbody></table>`;

    const classLabs = (await store.listLabs(user.classId)).slice().sort((a, b) => a.id - b.id);
    const drawerItems = classLabs
      .map(
        (
          item,
        ) => `<a class="drawer-item${item.id === lab.id ? ' active' : ''}" href="/student/labs/${item.id}">
            <span>${item.id}. ${escapeHtml(item.title)}</span>
            <span class="muted" style="font-size:0.78rem; white-space:nowrap;">${item.tests.length} test</span>
          </a>`,
      )
      .join('');

    const drawerHtml = `<div id="lab-drawer-backdrop" class="drawer-backdrop"></div>
      <aside id="lab-drawer" class="drawer-panel" aria-hidden="true" aria-label="Danh sách lab">
        <div class="drawer-head">
          <a class="drawer-title" href="/student">Danh sách lab <span aria-hidden="true">›</span></a>
          <button type="button" class="btn-ghost-list" data-drawer-close aria-label="Đóng">✕</button>
        </div>
        <div class="drawer-search-wrap">
          <input id="drawer-lab-search" class="drawer-search" type="search" placeholder="Tìm lab...">
        </div>
        <nav class="drawer-list">${drawerItems}</nav>
      </aside>`;

    const body = `${drawerHtml}<div class="lc-shell">
        <section class="lc-card" aria-label="Đề bài và bài nộp">
          <div class="lc-card-head">
            <div class="lc-tabs">
              <button type="button" class="lc-tab active" data-left-tab="description">Đề bài</button>
              <button type="button" class="lc-tab" data-left-tab="submissions">Bài nộp</button>
            </div>
          </div>
          <div class="lc-card-body" data-left-pane="description">
            <div class="student-lab-info">${renderLabInfo(lab, 'h1')}</div>
            <div class="lc-meta-pills">
              <span class="lc-pill">${lab.tests.length} test</span>
              <span class="lc-pill">${lab.constraints.length} constraint</span>
            </div>
            <div class="statement-body">${escapeHtml(lab.statement)}</div>

            <h2 class="lc-section-title">Constraint và mức trừ</h2>
            <table>
              <thead><tr><th>Constraint</th><th>Trừ</th></tr></thead>
              <tbody>${constraintRows}</tbody>
            </table>

            <div class="notice" style="margin-top:1rem; margin-bottom:0;">
              <svg class="alert-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
              <div>Bài nộp được soát bằng <strong>luật cứng</strong> và <strong>model ngôn ngữ</strong>. Model chỉ nhận đề bài, constraint và code <em>đã bỏ comment, tên và MSSV</em>. Model không quyết định điểm; trợ giảng xem lại verdict trước khi công bố.</div>
            </div>
          </div>
          <div class="lc-card-body lc-hidden" data-left-pane="submissions">
            ${submissionListRows}
            ${
              latest
                ? `<details class="card">
              <summary>Khiếu nại theo mã bài nộp</summary>
              <p class="muted">Chỉ áp dụng cho khoản trừ đã công bố của bài được tính. Mỗi khoản được gửi một lần trong 7 ngày.</p>
              <form data-appeal-by-id method="post" action="/student/submissions/${latest.id}/appeals">
                <label>Mã bài nộp của bạn <input type="text" inputmode="numeric" pattern="[1-9][0-9]*" required name="submissionId" value="${latest.id}"></label>
                <label>Ràng buộc <select name="constraintId" required>
                ${lab.constraints.map((c) => `<option value="${c.id}">${escapeHtml(c.text)}</option>`).join('')}
                </select></label>
                <label>Giải thích <textarea required rows="2" name="explanation" placeholder="Vì sao bạn không vi phạm?"></textarea></label>
                <button type="submit" class="btn btn-primary">Gửi khiếu nại</button>
              </form></details>`
                : ''
            }
          </div>
        </section>

        <section class="lc-card" aria-label="Trình soạn thảo mã nguồn">
          <div class="lc-card-head">
            <div class="lc-tabs">
              <button type="button" class="lc-tab active" data-right-tab="code">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--color-primary)" stroke-width="2.2" aria-hidden="true"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
                <span>Code</span>
              </button>
              <button type="button" id="right-tab-submission" class="lc-tab lc-hidden" data-right-tab="submission">
                <span id="right-tab-submission-label">Bài nộp</span>
                <span class="lc-tab-close" data-close-sub-tab aria-label="Đóng tab">✕</span>
              </button>
            </div>
          </div>
          <form id="student-submit-form" class="lc-editor-form" data-right-pane="code" method="post" action="/student/labs/${lab.id}/submit">
            <div class="lc-subbar">
              <span><strong>C++</strong></span>
              <span class="muted">Tự động lưu nháp khi gõ</span>
            </div>
            <div class="lc-editor-body">
              <div class="lc-gutter" aria-hidden="true">1</div>
              <textarea id="sourceCode" class="code-editor" name="sourceCode" placeholder="#include <iostream>&#10;int main() {&#10;  return 0;&#10;}" required></textarea>
            </div>
            <div class="lc-card-foot">
              <span>Chỉ bài nộp cuối cùng được tính</span>
              <span class="editor-stats" style="font-family:var(--font-mono);">Ln 1, Col 1 · 0 byte</span>
            </div>
          </form>
          <div class="lc-card-body lc-hidden" data-right-pane="submission">
            ${latest ? `<a class="btn btn-secondary btn-sm" data-sub-link href="/student/submissions/${latest.id}">Mở trang riêng ↗</a>` : ''}
            <div data-sub-preview>${preview}</div>
          </div>
        </section>
      </div>`;

    const headerNav =
      '<button type="button" class="btn-ghost-list" data-drawer-open aria-controls="lab-drawer" aria-expanded="false">' +
      '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>' +
      '<span>Danh sách lab</span></button>';
    const headerCenter =
      '<button type="submit" form="student-submit-form" class="btn btn-primary btn-sm"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>Nộp bài</button>';
    sendHtml(
      res,
      200,
      layout({
        title: lab.title,
        user,
        body,
        full: true,
        hideBrandText: true,
        headerNav,
        headerCenter,
      }),
    );
  }

  /**
   * The TA's view of one submission: the source with line numbers, the lines
   * quoted as evidence highlighted, and every constraint's verdict with the
   * same decision form as the review page. The source is untrusted input, so
   * every line goes through `escapeHtml` and nothing in it is ever run.
   *
   * @param {import('node:http').ServerResponse} res
   * @param {import('./store.js').User} user
   * @param {import('../domain/labs.js').Lab} lab
   * @param {Submission} submission
   * @param {'queue' | 'all'} tab the review tab the TA came from
   * @returns {Promise<void>}
   */
  async function renderTaSubmission(res, user, lab, submission, tab) {
    const student = store.findUser(submission.studentId);
    const verdicts = await store.listVerdictsForSubmission(submission.id);
    const returnTo = `/ta/submissions/${submission.id}?tab=${tab}`;

    // Counted submissions of the lab in id order, so a TA can go through them one by one.
    // On the queue tab, walk only submissions that actually have a queued
    // verdict (FAQ-10): otherwise "← Về review" could land on `?tab=queue#s<id>`
    // for a submission with no matching row, and the TA lands at the top.
    const counted = (await store.listSubmissions({ labId: lab.id }))
      .filter((entry) => entry.counted)
      .sort((a, b) => a.id - b.id);
    let eligible = counted;
    if (tab === 'queue') {
      const allVerdicts = await store.listVerdictsForLab(lab.id);
      const queuedSubmissionIds = new Set(
        selectReviewQueue(allVerdicts, { seed: lab.sampleSeed }).map(
          (verdict) => verdict.submissionId,
        ),
      );
      eligible = counted.filter((entry) => queuedSubmissionIds.has(entry.id));
    }
    const position = eligible.findIndex((entry) => entry.id === submission.id);
    const previous = position > 0 ? (eligible[position - 1] ?? null) : null;
    const next = position >= 0 ? (eligible[position + 1] ?? null) : null;
    const progressNote =
      position >= 0
        ? `<span class="pager-progress">Bài ${position + 1} / ${eligible.length}</span>`
        : '';
    const chevron = (/** @type {'previous' | 'next'} */ direction) =>
      `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${direction === 'previous' ? 'M10 4 6 8l4 4' : 'm6 4 4 4-4 4'}"/></svg>`;
    const pager = `<nav class="pager" aria-label="Điều hướng bài nộp">${
      previous === null
        ? `<button type="button" disabled aria-label="Bài trước">${chevron('previous')}</button>`
        : `<a href="/ta/submissions/${previous.id}?tab=${tab}" aria-label="Bài trước (#${previous.id})" title="Bài trước">${chevron('previous')}</a>`
    }${
      next === null
        ? `<button type="button" disabled aria-label="Bài sau">${chevron('next')}</button>`
        : `<a href="/ta/submissions/${next.id}?tab=${tab}" aria-label="Bài sau (#${next.id})" title="Bài sau">${chevron('next')}</a>`
    }${progressNote}</nav>`;

    // A TA pass does not clear the model's old evidence (`decideVerdict` only
    // overwrites it on `violation`), so a passed verdict must not relight its
    // stale lines.
    const highlighted = new Set(
      verdicts
        .filter((verdict) => verdict.taDecision !== 'pass')
        .flatMap((verdict) => verdict.evidence.map((e) => e.line)),
    );
    const lines = renderCppLines(submission.sourceCode);
    const code = lines
      .map(
        (text, index) =>
          `<tr id="L${index + 1}"${highlighted.has(index + 1) ? ' class="hl"' : ''}>` +
          `<td class="ln">${index + 1}</td><td class="src">${text}</td></tr>`,
      )
      .join('');

    const rows = lab.constraints
      .map((constraint) => {
        const verdict = verdicts.find((entry) => entry.constraintId === constraint.id) ?? null;
        const evidence =
          verdict === null || verdict.evidence.length === 0
            ? '<span class="muted">—</span>'
            : `<ul>${verdict.evidence
                .map(
                  (line) =>
                    `<li><a href="#L${line.line}">dòng ${line.line}</a>: <code>${escapeHtml(line.text)}</code></li>`,
                )
                .join('')}</ul>`;
        const source =
          verdict === null
            ? ''
            : `<div class="muted">bởi ${escapeHtml(verdict.decidedBy)}${
                verdict.unsureReason === null
                  ? ''
                  : ` · unsure: ${escapeHtml(verdict.unsureReason)}`
              }</div>`;
        return `<tr>
          <td>${escapeHtml(constraint.text)}<div class="muted">trừ ${constraint.deduction}</div></td>
          <td>${verdictBadge(verdict)}${source}</td>
          <td>${evidence}</td>
          <td>${verdict === null ? '<span class="muted">Chờ kết quả</span>' : lab.publishedAt ? (verdict.taDecision ?? '—') : decisionCell(verdict, returnTo)}</td>
        </tr>`;
      })
      .join('');

    const testStrip =
      submission.tests.length === 0
        ? '<span class="muted">Chưa có kết quả test</span>'
        : submission.tests
            .map(
              (test) =>
                `<span class="badge ${test.verdict === 'AC' ? 'pass' : 'violation'}">${escapeHtml(test.name)}: ${test.verdict}</span>`,
            )
            .join('');

    const reviewPanel = `<h2 id="verdicts">Kết quả kiểm tra ràng buộc</h2>
      ${
        rows === ''
          ? '<p class="muted">Lab này không có ràng buộc.</p>'
          : `<div class="review-table" role="region" aria-label="Kết quả kiểm tra ràng buộc" tabindex="0">
               <table class="vtable">
                 <thead><tr><th>Constraint</th><th>Verdict</th><th>Evidence</th><th>TA</th></tr></thead>
                 <tbody>${rows}</tbody>
               </table>
             </div>`
      }`;
    const queueLabel = tab === 'queue' ? 'Hàng đợi duyệt' : 'Danh sách duyệt';
    const queueItems = eligible
      .map((entry) => {
        const current = entry.id === submission.id;
        const name = store.findUser(entry.studentId)?.name ?? `user ${entry.studentId}`;
        return `<a class="drawer-item${current ? ' active' : ''}"${current ? ' aria-current="page"' : ''} href="/ta/submissions/${entry.id}?tab=${tab}">
          <span>#${entry.id} · ${escapeHtml(name)}</span><span class="muted">${escapeHtml(entry.status)}</span>
        </a>`;
      })
      .join('');
    const queueDrawer = `<aside id="review-drawer" class="drawer-panel" popover="auto" aria-label="${queueLabel}">
      <div class="drawer-head">
        <a class="drawer-title" href="/ta/labs/${lab.id}/review?tab=${tab}#s${submission.id}">${queueLabel} <span aria-hidden="true">›</span></a>
        <button type="button" class="btn-ghost-list" popovertarget="review-drawer" popovertargetaction="hide" aria-label="Đóng ${queueLabel.toLowerCase()}">✕</button>
      </div>
      <nav class="drawer-list" aria-label="Bài nộp trong danh sách">${queueItems || '<p class="muted">Danh sách chưa có bài nộp.</p>'}</nav>
    </aside>`;

    const body = `<div class="split">
        <section class="pane verdicts" aria-label="Chi tiết và duyệt bài nộp">
          <div class="lc-card-head"><span class="lc-tab active">Duyệt bài và đề bài</span></div>
          <div class="lc-card-body review-body">
            <h1>Bài nộp #${submission.id}</h1>
            <p class="review-meta"><strong>${escapeHtml(student?.name ?? `user ${submission.studentId}`)}</strong> ·
              <span class="badge ${submission.status === 'judged' ? 'pass' : 'pending'}">${escapeHtml(submission.status)}</span>
              ${submission.counted ? '' : '<span class="muted">· Bài cũ, không được tính</span>'}</p>
            <p class="review-meta muted">Nộp lúc ${escapeHtml(submission.submittedAt)}</p>
            <details class="review-statement">
              <summary>Đề bài</summary>
              <div class="statement-body">${escapeHtml(lab.statement)}</div>
            </details>
            ${lab.publishedAt && user.role === 'ta' ? taAppeals(lab, verdicts, await store.listAppeals(submission.id)) : ''}
            ${reviewPanel}
          </div>
        </section>
        <div class="review-stack">
          <section class="pane source" aria-labelledby="source-title">
            <div class="lc-card-head"><h2 id="source-title" class="lc-tab active">Mã nguồn</h2></div>
            <div class="lc-subbar"><strong>C++</strong><span>Chỉ đọc</span></div>
            <div class="lc-card-body review-code" role="region" aria-label="Nội dung mã nguồn" tabindex="0">
              <table class="code"><tbody>${code}</tbody></table>
            </div>
            <div class="lc-card-foot"><span>${highlighted.size > 0 ? 'Dòng tô vàng là bằng chứng' : ''}</span><span>${Buffer.byteLength(submission.sourceCode, 'utf8')} byte · ${lines.length} dòng</span></div>
          </section>
          <section class="lc-card review-tests" aria-labelledby="review-tests-title">
            <div class="lc-card-head"><h2 id="review-tests-title" class="lc-tab active">Kết quả test</h2></div>
            <div class="lc-card-body"><div class="test-strip">${testStrip}</div></div>
          </section>
        </div>
      </div>${queueDrawer}`;

    sendHtml(
      res,
      200,
      layout({
        title: `Bài nộp #${submission.id}`,
        user,
        body,
        wide: true,
        hideBrandText: true,
        headerNav: `<div class="workspace-actions">
          <button type="button" class="btn-ghost-list" popovertarget="review-drawer">
            <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M6 4h8M6 8h8m-8 4h8M2 4h.1M2 8h.1M2 12h.1"/></svg>
            ${queueLabel}
          </button>${pager}
        </div>`,
        enhance: false,
        headerInfo: renderLabInfo(lab),
      }),
      {
        'cache-control': 'no-store',
        'content-security-policy': `default-src 'none'; script-src 'sha256-${workspaceScriptHash}'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
      },
    );
  }

  /**
   * @param {import('node:http').ServerResponse} res
   * @param {import('./store.js').User} user
   * @param {Submission} submission
   * @returns {Promise<void>}
   */
  async function renderSubmission(res, user, submission) {
    const lab = await store.findLab(submission.labId);
    if (lab === null) {
      sendError(res, 404, 'Không tìm thấy lab của bài nộp.', { user });
      return;
    }

    const body = `<div class="page-header">
        <div>
          <h1>Bài nộp #${submission.id}</h1>
          <p class="page-meta">Lab: ${escapeHtml(lab.title)} · Nộp lúc ${escapeHtml(submission.submittedAt)} ${submission.counted ? '' : '· (bài cũ, không được tính)'}</p>
        </div>
        <a class="btn btn-secondary" href="/student/labs/${lab.id}">← Về lab</a>
      </div>
      ${await studentSubmissionDetails(lab, submission)}`;

    sendHtml(res, 200, layout({ title: `Bài nộp #${submission.id}`, user, body }));
  }

  /**
   * One publication gate for both the lab preview and the full student page.
   * @param {import('../domain/labs.js').Lab} lab
   * @param {Submission} submission
   */
  async function studentSubmissionDetails(lab, submission) {
    const tests =
      submission.tests.length === 0
        ? '<div class="card"><p class="muted" style="margin:0;">Chưa có kết quả test.</p></div>'
        : `<div class="table-wrap"><table><thead><tr><th>Test</th><th>Kết quả</th></tr></thead><tbody>
          ${submission.tests
            .map(
              (test) => `<tr><td><strong>${escapeHtml(test.name)}</strong></td>
              <td><span class="badge ${test.verdict === 'AC' ? 'pass' : 'violation'}">${test.verdict}</span></td></tr>`,
            )
            .join('')}
          </tbody></table></div>`;

    const nonAccepted = submission.judgeVerdict !== null && submission.judgeVerdict !== 'AC';
    const submissionVerdicts =
      lab.publishedAt === null || nonAccepted || !submission.counted
        ? []
        : await store.listVerdictsForSubmission(submission.id);
    const appeals = submissionVerdicts.length ? await store.listAppeals(submission.id) : [];
    const reasons = submissionVerdicts.length
      ? await store.reviewReasons(submission.id)
      : new Map();
    const { total: totalDeducted, score } = publishedScore(
      submissionVerdicts,
      lab.constraints,
      appeals,
    );
    const constraintScore = nonAccepted ? 0 : score;
    const sourceBytes = Buffer.byteLength(submission.sourceCode, 'utf8');

    const verdicts =
      lab.publishedAt === null
        ? `<div class="notice">
             <svg class="alert-icon" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
             <div>Verdict constraint chưa được công bố. Trợ giảng xem lại trước.</div>
           </div>`
        : !submission.counted
          ? '<p>Bài cũ, không tính điểm.</p>'
          : nonAccepted
            ? '<p>Điểm constraint: <strong>0 / 10</strong> · Bài không AC.</p>'
            : `<p>Tổng trừ: <strong>${totalDeducted}</strong> · Điểm constraint: <strong>${constraintScore} / 10</strong></p>
          <div class="table-wrap"><table><thead><tr><th>Constraint</th><th>Kết quả</th><th>Evidence</th><th>Trừ</th></tr></thead><tbody>
          ${submissionVerdicts
            .map((verdict) => {
              const constraint = lab.constraints.find((entry) => entry.id === verdict.constraintId);
              const isViolation =
                verdict.taDecision === 'violation' &&
                !appeals.some((a) => a.constraintId === verdict.constraintId && removed(a));
              const decisionLabel = isViolation ? 'violation' : 'pass';
              const deducted = isViolation ? (constraint?.deduction ?? 0) : 0;
              const evidenceHtml = isViolation
                ? evidenceList(verdict) +
                  '<p>' +
                  escapeHtml(
                    reasons.get(verdict.id) ?? 'TA xác nhận vi phạm tại các dòng bằng chứng.',
                  ) +
                  '</p>'
                : '<span class="muted">—</span>';
              return `<tr><td>${escapeHtml(constraint?.text ?? '')}</td>
                <td><span class="badge ${decisionLabel}">${decisionLabel}</span></td>
                <td>${evidenceHtml}</td>
                <td><strong>${deducted}</strong></td></tr>`;
            })
            .join('')}
          </tbody></table></div>`;

    const kpis = `<div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-label">Trạng thái</div><div class="kpi-value" aria-live="polite"><span data-status="${submission.status}" class="badge ${submission.status === 'judged' ? 'pass' : submission.status === 'error' ? 'violation' : 'pending'}">${submission.status}${submission.judgeVerdict ? ' · ' + escapeHtml(submission.judgeVerdict) : ''}</span></div></div>
      <div class="kpi-card" data-mark><div class="kpi-label">Điểm constraint</div><div class="kpi-value">${!submission.counted ? 'Bài cũ' : lab.publishedAt === null ? 'Chờ công bố' : `${constraintScore} / 10`}</div></div>
      <div class="kpi-card"><div class="kpi-label">Dung lượng code</div><div class="kpi-value">${sourceBytes} byte</div></div>
    </div>`;

    const codeRows = renderCppLines(submission.sourceCode)
      .map((text, index) => `<tr><td class="ln">${index + 1}</td><td class="src">${text}</td></tr>`)
      .join('');
    return `<div data-sub-detail="${submission.id}">
      ${kpis}
      <p data-notice role="status">${submission.status === 'error' ? 'Chấm bài gặp lỗi. Hãy báo trợ giảng kèm mã bài nộp.' : ''}</p>
      <div class="split-workspace">
        <div>
          <h2>Kết quả test</h2>
          <div data-tests>${tests}</div>
          <p class="muted">Không hiển thị input/output của test.</p>
        </div>
        <div>
          <h2>Verdict constraint</h2>
          <button type="button" class="btn btn-secondary btn-sm" data-refresh>Cập nhật điểm và phản hồi</button>
          <div data-review aria-live="polite">${verdicts}${studentAppeals(submission, lab, submissionVerdicts, appeals, clock.now())}</div>
        </div>
      </div>
      <h2>Code | C++</h2>
      <div class="lc-code-readonly"><table class="code"><tbody>${codeRows}</tbody></table></div>
    </div>`;
  }

  /**
   * @param {import('node:http').IncomingMessage} req
   * @param {import('node:http').ServerResponse} res
   * @returns {Promise<boolean>} whether this router handled the request
   */
  async function handle(req, res) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
    const method = req.method ?? 'GET';

    // The PA#2 API keeps its own router and contract.
    if (path === '/v1' || path.startsWith('/v1/')) return false;

    if (path === '/healthz') {
      if (method !== 'GET') {
        sendError(res, 405, 'Chỉ hỗ trợ GET.');
        return true;
      }
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end('{"status":"ok"}');
      return true;
    }

    if (path === '/') {
      const user = await currentUser(req);
      if (user === null) {
        renderLogin(res);
        return true;
      }
      redirect(
        res,
        user.role === 'observer' ? '/ops/logs' : user.role === 'student' ? '/student' : '/ta',
      );
      return true;
    }

    if (path === '/login') {
      if (method === 'GET') {
        renderLogin(res);
        return true;
      }
      if (method !== 'POST') {
        sendError(res, 405, 'Chỉ hỗ trợ GET và POST.');
        return true;
      }

      const form = await readForm(req, 64 * 1024);
      const token = (form.fields.token ?? '').trim();
      const user = token.length === 0 ? null : await signedInUser(token);
      if (user === null) {
        renderLogin(res, 'Token không hợp lệ.');
        return true;
      }

      redirect(res, '/', { 'set-cookie': serializeCookie(SESSION_COOKIE, token) });
      return true;
    }

    if (path === '/logout') {
      if (method !== 'POST') {
        sendError(res, 405, 'Chỉ hỗ trợ POST.');
        return true;
      }
      redirect(res, '/', { 'set-cookie': clearCookie(SESSION_COOKIE) });
      return true;
    }

    const user = await currentUser(req);

    if (await ops.handle(req, res, user, url)) return true;
    if (await handleResults(req, res, path, user, store, clock)) return true;

    if (path === '/ta' || path.startsWith('/ta/')) {
      if (user === null) {
        redirect(res, '/');
        return true;
      }
      if (user.role !== 'ta' && user.role !== 'admin') {
        sendError(res, 403, 'Chỉ trợ giảng hoặc quản trị viên được vào trang này.', { user });
        return true;
      }

      if (path === '/ta' && method === 'GET') {
        await renderTaHome(res, user);
        return true;
      }

      if (path === '/ta/labs/new' && method === 'GET') {
        if (user.role !== 'ta') {
          sendError(res, 403, 'Chỉ trợ giảng được tạo lab.', { user });
          return true;
        }
        renderLabForm(res, user);
        return true;
      }

      if (path === '/ta/labs' && method === 'POST') {
        if (user.role !== 'ta' || user.classId === null) {
          sendError(res, 403, 'Chỉ trợ giảng được tạo lab.', { user });
          return true;
        }

        const form = await readForm(req);
        if (form.tooLarge) {
          sendError(res, 413, 'Biểu mẫu quá lớn.', { user });
          return true;
        }

        const title = (form.fields.title ?? '').trim();
        const statement = (form.fields.statement ?? '').trim();
        const constraints = parseConstraintLines(form.fields.constraints ?? '');
        const tests = pairTestFiles(
          form.files.map((file) => ({
            name: basename(file.filename),
            content: file.content.toString('utf8'),
          })),
        );

        if (title.length === 0 || statement.length === 0) {
          sendError(res, 400, 'Tiêu đề và đề bài là bắt buộc.', { user });
          return true;
        }
        if (constraints.length === 0) {
          sendError(res, 400, 'Cần ít nhất một constraint.', { user });
          return true;
        }
        if (tests.length === 0) {
          sendError(res, 400, 'Cần ít nhất một cặp file NN.in / NN.out.', { user });
          return true;
        }

        const now = clock.now();
        const deadlineAt = parseLabDeadline(form.fields.deadline ?? '');
        if (deadlineAt === null) {
          sendError(res, 400, 'Hạn nộp không hợp lệ.', { user });
          return true;
        }

        const lab = await store.createLab({
          classId: user.classId,
          title,
          statement,
          tests,
          constraints,
          createdBy: user.id,
          now,
          deadlineAt,
        });

        redirect(res, `/ta/labs/${lab.id}/review`);
        return true;
      }

      const reviewId = idFrom(path, REVIEW_ROUTE);
      if (reviewId !== null) {
        if (method !== 'GET') {
          sendError(res, 405, 'Chỉ hỗ trợ GET.', { user });
          return true;
        }
        const lab = await store.findLab(reviewId);
        if (lab === null) {
          sendError(res, 404, 'Không tìm thấy lab.', { user });
          return true;
        }
        if (!canAccessLab(user, lab)) {
          sendError(res, 403, 'Lab này thuộc lớp khác.', { user });
          return true;
        }
        await renderReview(res, user, lab, url.searchParams.get('tab') === 'all' ? 'all' : 'queue');
        return true;
      }

      const taSubmissionId = idFrom(path, TA_SUBMISSION_ROUTE);
      if (taSubmissionId !== null) {
        if (method !== 'GET') {
          sendError(res, 405, 'Chỉ hỗ trợ GET.', { user });
          return true;
        }
        const submission = await store.findSubmission(taSubmissionId);
        const lab = submission === null ? null : await store.findLab(submission.labId);
        if (submission === null || lab === null) {
          sendError(res, 404, 'Không tìm thấy bài nộp.', { user });
          return true;
        }
        if (!canAccessLab(user, lab)) {
          sendError(res, 403, 'Lab này thuộc lớp khác.', { user });
          return true;
        }
        const tab = url.searchParams.get('tab') === 'all' ? 'all' : 'queue';
        await renderTaSubmission(res, user, lab, submission, tab);
        return true;
      }

      const publishId = idFrom(path, PUBLISH_ROUTE);
      if (publishId !== null) {
        if (method !== 'POST') {
          sendError(res, 405, 'Chỉ hỗ trợ POST.', { user });
          return true;
        }
        const lab = await store.findLab(publishId);
        if (lab === null) {
          sendError(res, 404, 'Không tìm thấy lab.', { user });
          return true;
        }
        if (!canAccessLab(user, lab)) {
          sendError(res, 403, 'Lab này thuộc lớp khác.', { user });
          return true;
        }
        if (lab.publishedAt !== null) {
          redirect(res, `/ta/labs/${lab.id}/review`);
          return true;
        }
        const now = clock.now();
        if (now.getTime() < Date.parse(lab.deadlineAt)) {
          sendError(res, 400, 'Chưa hết hạn nộp bài, chưa thể công bố.', { user });
          return true;
        }
        const countedSubmissions = (await store.listSubmissions({ labId: lab.id })).filter(
          (submission) => submission.counted,
        );
        if (countedSubmissions.some((submission) => submission.status !== 'judged')) {
          sendError(res, 409, 'Còn bài nộp đang chờ chấm, chưa thể công bố.', { user });
          return true;
        }
        const allVerdicts = await store.listVerdictsForLab(lab.id);
        const queue = selectReviewQueue(allVerdicts, { seed: lab.sampleSeed });
        if (queue.some((verdict) => verdict.taDecision === null)) {
          sendError(res, 409, 'Còn mục chưa được trợ giảng quyết định, chưa thể công bố.', {
            user,
          });
          return true;
        }
        await store.publishLab(lab.id, now.toISOString());
        logger?.info('lab.published', { labId: lab.id });
        redirect(res, `/ta/labs/${lab.id}/review`);
        return true;
      }

      const verdictId = idFrom(path, TA_VERDICT_ROUTE);
      if (verdictId !== null) {
        if (method !== 'POST') {
          sendError(res, 405, 'Chỉ hỗ trợ POST.', { user });
          return true;
        }

        const verdict = await store.findVerdict(verdictId);
        if (verdict === null) {
          sendError(res, 404, 'Không tìm thấy verdict.', { user });
          return true;
        }
        const submission = await store.findSubmission(verdict.submissionId);
        const lab = submission === null ? null : await store.findLab(submission.labId);
        if (submission === null || lab === null) {
          sendError(res, 404, 'Không tìm thấy bài nộp.', { user });
          return true;
        }
        if (!canAccessLab(user, lab)) {
          sendError(res, 403, 'Lab này thuộc lớp khác.', { user });
          return true;
        }

        const form = await readForm(req, 64 * 1024);
        if (lab.publishedAt !== null) {
          const backTo = `/ta/submissions/${submission.id}?tab=all`;
          if (user.role !== 'ta' || form.fields.correction !== 'remove') {
            sendError(res, 409, 'Không thể sửa verdict đã công bố.', { user, backTo });
            return true;
          }
          const reason = form.fields.reason?.trim();
          if (!reason) {
            sendError(res, 422, 'Cần ghi lý do sửa điểm.', { user, backTo });
            return true;
          }
          const appeal = (await store.listAppeals(submission.id)).find(
            (a) => a.constraintId === verdict.constraintId,
          );
          if (
            !appeal ||
            !(await store.decideAppeal(appeal.id, {
              action: 'corrected',
              actorId: user.id,
              reason,
              decidedAt: clock.now().toISOString(),
            }))
          ) {
            sendError(res, 409, 'Chỉ sửa một lần cho khoản trừ đã bác khiếu nại.', {
              user,
              backTo,
            });
            return true;
          }
          redirect(res, backTo);
          return true;
        }
        // Only a fixed in-site path is accepted, so the form cannot redirect
        // elsewhere. Resolved before validation too, so a rejected decision
        // (invalid value, missing evidence, out-of-range line) still sends the
        // TA back to the submission they were on instead of the home page.
        const next = form.fields.next ?? '';
        const onPage =
          next === `/ta/submissions/${submission.id}?tab=all` ||
          next === `/ta/submissions/${submission.id}?tab=queue` ||
          next === `/ta/submissions/${submission.id}`;
        const backTo = onPage ? next : `/ta/labs/${lab.id}/review`;

        const decision = form.fields.decision;
        if (decision !== 'pass' && decision !== 'violation') {
          sendError(res, 400, 'Quyết định của trợ giảng phải là pass hoặc violation.', {
            user,
            backTo,
          });
          return true;
        }
        const evidence = parseEvidenceLines(form.fields.evidence ?? '');
        const maxLine = submission.sourceCode.split('\n').length;
        const error = validateDecision(decision, evidence, maxLine);
        if (error !== null) {
          sendError(res, 400, error, { user, backTo });
          return true;
        }

        const reason =
          form.fields.reason?.trim() ||
          (decision === 'violation'
            ? 'TA xác nhận vi phạm tại các dòng bằng chứng.'
            : 'TA xác nhận đạt.');
        if (
          !(await store.decideVerdict(verdictId, decision, evidence, {
            actorId: user.id,
            decidedAt: clock.now().toISOString(),
            reason,
          }))
        ) {
          sendError(res, 409, 'Đã công bố điểm. Hãy xử lý trong phần khiếu nại.', { user, backTo });
          return true;
        }
        redirect(res, onPage ? `${next}#verdicts` : `/ta/labs/${lab.id}/review`);
        return true;
      }

      sendError(res, 404, 'Không có trang này.', { user });
      return true;
    }

    if (path === '/student' || path.startsWith('/student/')) {
      if (user === null) {
        redirect(res, '/');
        return true;
      }
      if (user.role !== 'student') {
        sendError(res, 403, 'Chỉ sinh viên được vào trang này.', { user });
        return true;
      }

      if (path === '/student' && method === 'GET') {
        await renderStudentHome(res, user);
        return true;
      }

      const labId = idFrom(path, STUDENT_LAB_ROUTE);
      if (labId !== null && method === 'GET') {
        const lab = await store.findLab(labId);
        if (lab === null) {
          sendError(res, 404, 'Không tìm thấy lab.', { user });
          return true;
        }
        if (lab.classId !== user.classId) {
          sendError(res, 403, 'Lab này thuộc lớp khác.', { user });
          return true;
        }
        await renderStudentLab(res, user, lab);
        return true;
      }

      const submitLabId = idFrom(path, STUDENT_SUBMIT_ROUTE);
      if (submitLabId !== null) {
        if (method !== 'POST') {
          sendError(res, 405, 'Chỉ hỗ trợ POST.', { user });
          return true;
        }
        const lab = await store.findLab(submitLabId);
        if (lab === null) {
          sendError(res, 404, 'Không tìm thấy lab.', { user });
          return true;
        }
        if (lab.classId !== user.classId) {
          sendError(res, 403, 'Lab này thuộc lớp khác.', { user });
          return true;
        }
        if (clock.now().getTime() > Date.parse(lab.deadlineAt)) {
          sendError(res, 403, 'Đã quá hạn nộp bài.', { user });
          return true;
        }

        const form = await readForm(req);
        if (form.tooLarge) {
          sendError(res, 413, 'Bài nộp quá lớn.', { user });
          return true;
        }

        const sourceCode = form.fields.sourceCode ?? '';
        if (sourceCode.trim().length === 0) {
          sendError(res, 400, 'Mã nguồn không được để trống.', { user });
          return true;
        }
        if (Buffer.byteLength(sourceCode, 'utf8') > MAX_SOURCE_BYTES) {
          sendError(res, 400, 'Mã nguồn tối đa 64 KiB.', { user });
          return true;
        }

        const traceId = newTraceId();
        const startedAt = clock.now();
        const submission = await runWithLogContext({ traceId, labId: lab.id }, async () => {
          const created = await store.createSubmission({
            labId: lab.id,
            studentId: user.id,
            sourceCode,
            submittedAt: startedAt.toISOString(),
            traceId,
          });
          logger?.info('submission.received', {
            submissionId: created.id,
            labId: lab.id,
            bytes: Buffer.byteLength(sourceCode, 'utf8'),
          });
          return created;
        });
        await tracer?.recordSpan({
          traceId,
          submissionId: submission.id,
          stage: 'http.submit',
          startedAt,
          endedAt: clock.now(),
          status: 'ok',
          attributes: { labId: lab.id, bytes: Buffer.byteLength(sourceCode, 'utf8') },
        });

        res.setHeader('x-trace-id', traceId);
        redirect(res, `/student/submissions/${submission.id}`);
        return true;
      }

      const submissionId = idFrom(path, STUDENT_SUBMISSION_ROUTE);
      if (submissionId !== null && method === 'GET') {
        const submission = await store.findSubmission(submissionId);
        if (submission === null) {
          sendError(res, 404, 'Không tìm thấy bài nộp.', { user });
          return true;
        }
        if (submission.studentId !== user.id) {
          sendError(res, 403, 'Đây không phải bài nộp của bạn.', { user });
          return true;
        }
        await renderSubmission(res, user, submission);
        return true;
      }

      sendError(res, 404, 'Không có trang này.', { user });
      return true;
    }

    return false;
  }

  return { handle };
}
