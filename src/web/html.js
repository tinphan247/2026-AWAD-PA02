/**
 * Minimal server-rendered HTML for the PA#3 flow (criterion 1).
 *
 * No template engine and no client framework: the brief only needs the flow to
 * be usable through the product, so the pages are plain HTML strings with
 * every interpolated value escaped.
 */

/** @type {Readonly<Record<string, string>>} */
const ESCAPES = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});

/**
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ESCAPES[char] ?? char);
}

/** @typedef {{ id: number, name: string, role: 'admin' | 'ta' | 'student' }} SessionUser */

/**
 * @param {{ title: string, user?: SessionUser | null, body: string, wide?: boolean }} input
 * @returns {string}
 */
export function layout({ title, user = null, body, wide = false }) {
  const nav =
    user === null
      ? ''
      : `<nav><span>${escapeHtml(user.name)} (${escapeHtml(user.role)})</span>
         <form method="post" action="/logout"><button type="submit">Đăng xuất</button></form></nav>`;

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · LeeTKOB</title>
<style>
  body { font-family: system-ui, sans-serif; margin: 0; color: #111; background: #fafafa; }
  header { background: #1f2937; color: #fff; padding: .75rem 1.25rem; }
  nav { display: flex; gap: 1rem; align-items: center; justify-content: space-between; }
  nav form { margin: 0; }
  main { max-width: 64rem; margin: 1.5rem auto; padding: 0 1.25rem 3rem; }
  main.wide { max-width: 96rem; }
  table { border-collapse: collapse; width: 100%; background: #fff; }
  th, td { border: 1px solid #d1d5db; padding: .45rem .6rem; text-align: left; vertical-align: top; }
  th { background: #f3f4f6; }
  .badge { display: inline-block; padding: .1rem .45rem; border-radius: .3rem; font-size: .85em; }
  .pass { background: #dcfce7; color: #166534; }
  .violation { background: #fee2e2; color: #991b1b; }
  .unsure { background: #fef3c7; color: #92400e; }
  .pending { background: #e5e7eb; color: #374151; }
  .muted { color: #6b7280; }
  .error { background: #fee2e2; color: #991b1b; padding: .75rem; border-radius: .3rem; }
  .notice { background: #eff6ff; border-left: 4px solid #2563eb; padding: .75rem 1rem; }
  label { display: block; margin-top: .75rem; font-weight: 600; }
  input[type=text], textarea { width: 100%; box-sizing: border-box; padding: .5rem; font: inherit; }
  textarea { min-height: 8rem; }
  button { font: inherit; padding: .45rem .9rem; margin-top: .5rem; cursor: pointer; }
  code { background: #f3f4f6; padding: 0 .2rem; }
  .split { display: grid; grid-template-columns: minmax(30rem, 1.3fr) 1fr; gap: 1rem; height: calc(100vh - 17rem); min-height: 24rem; }
  .pane { overflow: auto; min-width: 0; background: #fff; border: 1px solid #d1d5db; padding: 0 .75rem .75rem; }
  .pane h2 { position: sticky; top: 0; margin: 0 -.75rem .5rem; padding: .5rem .75rem; background: #f3f4f6; font-size: 1rem; }
  table.vtable { font-size: .9rem; }
  table.vtable ul { margin: 0; padding-left: 1.1rem; }
  table.vtable textarea { min-height: 2.75rem; }
  table.vtable select, table.vtable button { margin-top: .25rem; }
  @media (max-width: 60rem) { .split { display: block; height: auto; } .pane { max-height: 32rem; margin-bottom: 1rem; } }
  table.code { font: .85rem/1.35 ui-monospace, monospace; }
  table.code { width: auto; min-width: 100%; }
  table.code td { padding: 0 .5rem; border: 0; }
  table.code .ln { width: 1%; color: #6b7280; text-align: right; user-select: none; background: #f3f4f6; }
  table.code .src { white-space: pre; }
  table.code tr.hl { background: #fef08a; }
  ul.tabs { display: flex; gap: .5rem; list-style: none; padding: 0; }
  ul.tabs a { padding: .35rem .7rem; border: 1px solid #d1d5db; border-radius: .3rem; text-decoration: none; }
  ul.tabs a[aria-current=page] { background: #1f2937; color: #fff; }
</style>
</head>
<body>
<header>${nav}</header>
<main${wide ? ' class="wide"' : ''}>${body}</main>
</body>
</html>`;
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {string} html
 * @param {Record<string, string>} [extraHeaders]
 * @returns {void}
 */
export function sendHtml(res, status, html, extraHeaders = {}) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...extraHeaders });
  res.end(html);
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {string} location
 * @param {Record<string, string>} [extraHeaders]
 * @returns {void}
 */
export function redirect(res, location, extraHeaders = {}) {
  res.writeHead(303, { location, ...extraHeaders });
  res.end();
}

/**
 * @param {import('node:http').ServerResponse} res
 * @param {number} status
 * @param {string} message
 * @param {{ user?: SessionUser | null, backTo?: string }} [options] `backTo` is a
 *   fixed in-site path to link back to (e.g. the page the TA came from) instead
 *   of the default home link, so a rejected form does not strand the TA.
 * @returns {void}
 */
export function sendError(res, status, message, { user = null, backTo = '/' } = {}) {
  const html = layout({
    title: `Lỗi ${status}`,
    user,
    body: `<h1>Lỗi ${status}</h1><p class="error">${escapeHtml(message)}</p>
           <p><a href="${escapeHtml(backTo)}">${backTo === '/' ? 'Về trang chủ' : '← Quay lại'}</a></p>`,
  });
  sendHtml(res, status, html);
}
