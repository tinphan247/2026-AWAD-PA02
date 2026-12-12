import { APPEAL_WINDOW, publishedScore, removed } from '../domain/appeals.js';
import { escapeHtml as esc } from './html.js';

/** @typedef {import('../domain/appeals.js').Appeal} Appeal */
/** @typedef {import('../domain/labs.js').Lab} Lab */
/** @typedef {import('./store.js').Submission} Submission */
/** @typedef {import('../domain/review.js').Verdict} Verdict */

const labels = {
  pending: 'Chờ phản hồi',
  accepted: 'Đã chấp nhận',
  rejected: 'Đã bác',
  corrected: 'TA đã sửa điểm',
};
/** @param {Appeal} appeal @param {boolean} ta */
function history(appeal, ta) {
  return `<p><strong>Đơn #${appeal.id}</strong> · ${esc(appeal.createdAt)}</p>
<p>${esc(appeal.explanation)}</p>${
    appeal.events.length === 0
      ? '<span class="badge pending">Chờ phản hồi</span>'
      : appeal.events
          .map(
            (e) => `<p><strong>${labels[e.action]}</strong> · ${e.before} → ${e.after} điểm
<br>${esc(e.reason)}<br><small>${ta ? 'TA #' + e.actorId + ' · ' : ''}${esc(e.decidedAt)}</small></p>`,
          )
          .join('')
  }`;
}

/** @param {Submission} sub @param {Lab} lab @param {Verdict[]} verdicts @param {Appeal[]} appeals @param {Date} now */
export function studentAppeals(sub, lab, verdicts, appeals, now) {
  if (!sub.counted || sub.status !== 'judged' || sub.judgeVerdict !== 'AC' || !lab.publishedAt)
    return '';
  const deadline = Date.parse(lab.publishedAt) + APPEAL_WINDOW;
  const closed = now.getTime() >= deadline;
  const deductions = verdicts.filter((v) => v.taDecision === 'violation');
  const items = lab.constraints
    .filter((c) => c.deduction > 0 && deductions.some((v) => v.constraintId === c.id))
    .map((c) => {
      const appeal = appeals.find((a) => a.constraintId === c.id);
      return `<section class="card"><strong>${esc(c.text)} · ${c.deduction} điểm</strong>
 ${
   appeal
     ? history(appeal, false)
     : closed
       ? '<p>Đã hết hạn khiếu nại.</p>'
       : `
 <form method="post" action="/student/submissions/${sub.id}/appeals">
 <input type="hidden" name="constraintId" value="${c.id}">
 <label>Vì sao bạn không vi phạm ràng buộc này?
 <textarea name="explanation" rows="3" required placeholder="Giải thích bằng ít nhất một câu."></textarea></label>
 <button type="submit" class="btn btn-primary">Gửi khiếu nại</button></form>`
 }
 </section>`;
    });
  if (!items.length) return '';
  return `<h3>Khiếu nại và phản hồi</h3><p class="muted">Một lần cho mỗi khoản trừ · Hạn ${new Date(deadline).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })} (UTC+7)</p>${items.join('')}`;
}

/** @param {Appeal[]} appeals */
export function appealList(appeals) {
  const pending = appeals.filter((a) => !a.events.length);
  return `<section class="card"><h2>Khiếu nại · ${pending.length} chờ xử lý</h2>
 ${appeals.length ? appeals.map((a) => `<p><a href="/ta/submissions/${a.submissionId}?tab=all#appeal-${a.id}">Đơn #${a.id} · Bài #${a.submissionId}</a> · ${labels[a.events.at(-1)?.action ?? 'pending']}</p>`).join('') : '<p class="muted">Chưa có khiếu nại.</p>'}</section>`;
}

/** @param {Lab} lab @param {Verdict[]} verdicts @param {Appeal[]} appeals */
export function taAppeals(lab, verdicts, appeals) {
  if (!appeals.length) return '';
  const { score } = publishedScore(verdicts, lab.constraints, appeals);
  return (
    `<h2>Khiếu nại · ${score} / 10</h2>` +
    appeals
      .map((a) => {
        const c = lab.constraints.find((c) => c.id === a.constraintId);
        const verdict = verdicts.find((v) => v.constraintId === a.constraintId);
        if (!c || !verdict) return '';
        const next = publishedScore(
          verdicts.filter((v) => v.constraintId !== c.id),
          lab.constraints,
          appeals,
        ).score;
        const correction = a.events.length > 0;
        return `<section class="card" id="appeal-${a.id}"><strong>${esc(c.text)}</strong>
 ${history(a, true)}
 ${
   removed(a)
     ? ''
     : `<form action="${correction ? '/ta/verdicts/' + verdict.id : '/ta/appeals/' + a.id + '/decision'}" method="post">
 <label>Lý do <textarea name="reason" required rows="2"></textarea></label>
 <p>Gỡ khoản trừ · ${score} → ${next} điểm</p>
 ${
   correction
     ? '<button type="submit" name="correction" value="remove">Sửa điểm riêng, giữ nguyên đơn đã bác</button>'
     : '<button type="submit" name="decision" value="accepted">Chấp nhận</button> <button type="submit" name="decision" value="rejected" class="btn btn-secondary">Bác đơn</button>'
 }
 </form>`
 }</section>`;
      })
      .join('')
  );
}
