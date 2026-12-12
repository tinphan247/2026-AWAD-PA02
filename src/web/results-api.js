import { STATUS_CODES } from 'node:http';
import { PROBLEM_BASE } from '../http/problem.js';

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
 */
export async function handleResults(req, res, path, user, store) {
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
