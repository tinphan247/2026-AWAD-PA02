import { STATUS_CODES } from 'node:http';
import { PROBLEM_BASE } from '../http/problem.js';
import { APPEAL_WINDOW } from '../domain/appeals.js';
import { readForm } from './form.js';
import { redirect, sendError } from './html.js';

/** @typedef {import('node:http').ServerResponse} Response */
/** @typedef {ReturnType<typeof import('./store.js').createWebStore>} Store */

/** @param {Response} res @param {number} status @param {object} data */
function json(res, status, data) {
  res.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': status >= 400 ? 'application/problem+json' : 'application/json',
  });
  res.end(JSON.stringify(data));
  return true;
}

/** @param {Response} res @param {number} status @param {string} kind @param {string} detail */
function problem(res, status, kind, detail) {
  return json(res, status, {
    type: PROBLEM_BASE + kind,
    title: STATUS_CODES[status],
    status,
    detail,
  });
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {Response} res
 * @param {string} path
 * @param {import('./store.js').User | null} user
 * @param {Store} store
 * @param {{now:()=>Date}} clock
 */
export async function handleResults(req, res, path, user, store, clock) {
  const create = /^\/student\/submissions\/(\d+)\/appeals$/.exec(path);
  const decide = /^\/ta\/appeals\/(\d+)\/decision$/.exec(path);
  if (create || decide) {
    const html = req.headers.accept?.includes('text/html');
    let backTo = '/';
    /** @param {number} status @param {string} kind @param {string} detail */
    function fail(status, kind, detail) {
      if (!html) return problem(res, status, kind, detail);
      sendError(res, status, kind + ' · ' + detail, { user, backTo });
      return true;
    }
    if (!user) return fail(401, 'unauthorized', 'Hãy đăng nhập lại.');
    if (user.role !== (create ? 'student' : 'ta'))
      return fail(403, 'forbidden', 'Không đúng vai trò.');
    if (req.method !== 'POST') return fail(405, 'method-not-allowed', 'Chỉ hỗ trợ POST.');
    const id = Number(create?.[1] ?? decide?.[1]);
    if (!Number.isSafeInteger(id)) return fail(404, 'not-found', 'ID không hợp lệ.');
    const appeal = decide ? await store.findAppeal(id) : null;
    if (decide && !appeal) return fail(404, 'not-found', 'Không tìm thấy khiếu nại.');
    const sub = await store.findSubmission(appeal?.submissionId ?? id);
    const lab = sub && (await store.findLab(sub.labId));
    if (!sub || !lab) return fail(404, 'not-found', 'Không tìm thấy bài nộp.');
    if (user.classId !== lab.classId || (create && user.id !== sub.studentId))
      return fail(403, 'forbidden', 'Bạn không có quyền xử lý bài nộp này.');
    backTo = create ? '/student/submissions/' + sub.id : '/ta/submissions/' + sub.id + '?tab=all';
    const now = clock.now();
    if (!lab.publishedAt || now.getTime() < Date.parse(lab.publishedAt))
      return fail(409, 'lab-not-published', 'Lab chưa công bố điểm.');
    if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/x-www-form-urlencoded')
      return fail(415, 'unsupported-media-type', 'Hãy dùng form URL-encoded.');
    const { fields, tooLarge } = await readForm(req, 64 * 1024);
    if (tooLarge) return fail(413, 'payload-too-large', 'Nội dung quá dài.');
    if (create) {
      if (fields.submissionId !== undefined && fields.submissionId !== String(id))
        return fail(422, 'not-appealable', 'Mã bài nộp không khớp.');
      if (now.getTime() >= Date.parse(lab.publishedAt) + APPEAL_WINDOW)
        return fail(409, 'appeal-window-closed', 'Đã hết hạn khiếu nại.');
      const constraintId = Number(fields.constraintId);
      const c = lab.constraints.find((c) => c.id === constraintId);
      const eligible =
        sub.counted &&
        sub.status === 'judged' &&
        sub.judgeVerdict === 'AC' &&
        c &&
        c.deduction > 0 &&
        /^[1-9]\d*$/.test(fields.constraintId ?? '');
      if (
        !eligible ||
        !(await store.listVerdictsForSubmission(sub.id)).some(
          (v) => v.constraintId === constraintId && v.taDecision === 'violation',
        )
      )
        return fail(422, 'not-appealable', 'Chỉ được khiếu nại khoản trừ của bài được tính.');
      const explanation = fields.explanation?.trim();
      if (!explanation)
        return fail(422, 'explanation-required', 'Cần giải thích vì sao bạn không vi phạm.');
      const created = await store.createAppeal({
        submissionId: sub.id,
        constraintId,
        explanation,
        createdAt: now.toISOString(),
      });
      if (!created) return fail(409, 'appeal-exists', 'Đã gửi khiếu nại cho khoản trừ này.');
      if (!html)
        return json(res, 201, { id: created.id, status: 'pending', createdAt: created.createdAt });
    } else {
      const action = fields.decision;
      if (action !== 'accepted' && action !== 'rejected')
        return fail(422, 'invalid-decision', 'Hãy chọn chấp nhận hoặc bác.');
      const reason = fields.reason?.trim();
      if (!reason) return fail(422, 'reason-required', 'Cần ghi lý do quyết định.');
      const event = await store.decideAppeal(id, {
        action,
        actorId: user.id,
        reason,
        decidedAt: now.toISOString(),
      });
      if (!event) return fail(409, 'appeal-already-decided', 'Đơn đã có quyết định.');
      if (!html)
        return json(res, 200, {
          id,
          status: action,
          decidedAt: event.decidedAt,
          before: event.before,
          after: event.after,
        });
    }
    redirect(res, backTo);
    return true;
  }
  const match = /^\/student\/submissions\/(\d+)\/status$/.exec(path);
  if (!match) return false;
  if (!user) return problem(res, 401, 'unauthorized', 'Hãy đăng nhập lại.');
  if (user.role !== 'student')
    return problem(res, 403, 'forbidden', 'Chỉ sinh viên được xem kết quả của mình.');
  if (req.method !== 'GET') return problem(res, 405, 'method-not-allowed', 'Chỉ hỗ trợ GET.');
  const id = Number(match[1]);
  const row = Number.isSafeInteger(id) ? await store.readJudgeStatus(id) : null;
  if (!row) return problem(res, 404, 'not-found', 'Không tìm thấy bài nộp.');
  if (row.studentId !== user.id || row.classId !== user.classId)
    return problem(res, 403, 'forbidden', 'Bạn không có quyền xem bài nộp này.');
  const { status, judgeVerdict, tests, counted, publishedAt } = row;
  return json(res, 200, {
    id,
    status,
    judgeVerdict,
    tests: tests.map(({ name, verdict }) => ({ name, verdict })),
    counted,
    publishedAt,
  });
}
