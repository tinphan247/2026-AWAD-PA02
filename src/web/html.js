/**
 * Server-rendered HTML layout, design tokens, and progressive enhancement
 * for the LeeTKOB web UI (Light Academic / LMS theme).
 *
 * Every interpolated value must pass through `escapeHtml()`.
 */

import { cppTokenLines, tokenizeCpp } from './cpp-highlight.js';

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

const CSS = `
:root {
  --color-bg: #F0FDFA;
  --color-surface: #FFFFFF;
  --color-surface-muted: #F8FAFC;
  --color-surface-tint: #CCFBF1;
  --color-primary: #0F766E;
  --color-primary-hover: #0D9488;
  --color-primary-light: #E6FFFA;
  --color-accent: #D97706;
  --color-accent-bg: #FEF3C7;
  --color-text: #134E4A;
  --color-text-strong: #0F172A;
  --color-text-muted: #475569;
  --color-border: #CBD5E1;
  --color-border-teal: #99F6E4;
  --color-success: #166534;
  --color-success-bg: #DCFCE7;
  --color-danger: #991B1B;
  --color-danger-bg: #FEE2E2;
  --color-warning: #92400E;
  --color-warning-bg: #FEF3C7;
  --color-neutral: #334155;
  --color-neutral-bg: #E2E8F0;
  --font-sans: 'IBM Plex Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --radius-sm: 6px;
  --radius-md: 10px;
  --radius-lg: 14px;
  --shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.05);
  --shadow-md: 0 4px 14px rgba(19, 78, 74, 0.08);
}

*, *::before, *::after { box-sizing: border-box; }

body {
  font-family: var(--font-sans);
  margin: 0;
  color: var(--color-text-strong);
  background: var(--color-bg);
  line-height: 1.55;
  -webkit-font-smoothing: antialiased;
}

a {
  color: var(--color-primary);
  text-decoration: none;
  font-weight: 500;
}
a:hover { text-decoration: underline; }
a:focus-visible, button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  background: var(--color-surface);
  border-bottom: 1px solid var(--color-border-teal);
  box-shadow: var(--shadow-sm);
}
.topbar-inner {
  max-width: 96rem;
  margin: 0 auto;
  padding: 0.42rem 1.25rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-weight: 700;
  font-size: 0.98rem;
  color: var(--color-text);
  letter-spacing: -0.01em;
}
.brand:hover { text-decoration: none; color: var(--color-primary); }
.brand-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1.65rem;
  height: 1.65rem;
  border-radius: var(--radius-sm);
  background: var(--color-primary);
  color: #FFFFFF;
}

.account-menu { position: relative; }
.account-avatar {
  display: grid;
  place-items: center;
  width: 2.35rem;
  height: 2.35rem;
  border-radius: 50%;
  border: 1px solid var(--color-border);
  background: var(--color-surface-tint);
  color: var(--color-text);
  font-size: 0.83rem;
  font-weight: 700;
  cursor: pointer;
}
.account-avatar::-webkit-details-marker { display: none; }
.account-avatar:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.account-menu[open] .account-avatar { border-color: var(--color-primary); }
.account-panel {
  position: absolute;
  top: calc(100% + 0.5rem);
  right: 0;
  width: min(15rem, calc(100vw - 2rem));
  display: grid;
  gap: 0.65rem;
  padding: 0.85rem;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);
  overflow-wrap: anywhere;
}
.account-panel .role-tag { justify-self: start; }
.account-panel form { margin: 0; }
.workspace-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}
.workspace-size { position: relative; }
.workspace-size summary {
  display: flex;
  width: fit-content;
  list-style: none;
  cursor: pointer;
}
.workspace-size summary::-webkit-details-marker { display: none; }
.workspace-size summary:focus-visible { outline: 2px solid var(--color-primary); outline-offset: 2px; }
.workspace-size .account-panel { font-size: 0.85rem; }
.workspace-size fieldset { margin: 0; padding: 0.4rem 0.65rem; border: 1px solid var(--color-border); }
.workspace-size label { display: block; margin: 0.25rem 0; }
.workspace-size input { width: auto; }
.workspace-size p { margin: 0; }
@media (max-width: 1023px) {
  .workspace-size:not(:has(.workspace-height)) { display: none; }
  .workspace-width { display: none; }
  .workspace-size .account-panel { left: 0; right: auto; }
}
.role-tag {
  font-size: 0.7rem;
  font-weight: 600;
  text-transform: uppercase;
  padding: 0.08rem 0.38rem;
  border-radius: 999px;
  background: var(--color-surface-tint);
  color: var(--color-text);
}

main {
  max-width: 78rem;
  margin: 1rem auto;
  padding: 0 1.25rem 2.5rem;
}
main.wide,
main.lc-main {
  max-width: 100%;
  margin: 0;
  padding: 0.5rem;
}

h1 {
  font-size: 1.6rem;
  line-height: 1.25;
  margin: 0 0 0.5rem;
  color: var(--color-text);
  letter-spacing: -0.015em;
}
h2 {
  font-size: 1.15rem;
  line-height: 1.3;
  margin: 0 0 0.75rem;
  color: var(--color-text);
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 1.25rem;
}
.page-meta {
  color: var(--color-text-muted);
  font-size: 0.925rem;
  margin: 0.25rem 0 0;
}

.card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
  padding: 1.25rem;
  margin-bottom: 1.25rem;
}
.card-teal {
  border-color: var(--color-border-teal);
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
  gap: 0.9rem;
  margin-bottom: 1.25rem;
}
.kpi-card {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 0.9rem 1rem;
  box-shadow: var(--shadow-sm);
}
.kpi-label {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.03em;
}
.kpi-value {
  font-size: 1.35rem;
  font-weight: 700;
  color: var(--color-text);
  margin-top: 0.2rem;
}

.split-workspace {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}
@media (min-width: 1024px) {
  .split-workspace {
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.95fr);
  }
  .sticky-pane {
    position: sticky;
    top: 4.75rem;
  }
}

/* Shared student and review workspace layout. */
.lc-shell,
.split {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.5rem;
}
@media (min-width: 1024px) {
  .lc-shell,
  .split {
    display: flex;
    height: calc(100dvh - 3.65rem);
    min-height: 28rem;
  }
  .lc-shell > .lc-card:first-child,
  .split > .verdicts {
    flex: 0 0 auto;
    width: 48%;
    min-width: min(23rem, 36%);
    max-width: 68%;
    resize: horizontal;
  }
  .lc-shell > .lc-card:nth-child(2),
  .split > .review-stack { flex: 1; }
  body:has(#workspace-width-even:checked) :is(.lc-shell > .lc-card:first-child, .split > .verdicts) {
    width: calc(50% - 0.25rem) !important;
    resize: none;
  }
  body:has(#workspace-width-code:checked) :is(.lc-shell > .lc-card:first-child, .split > .verdicts) {
    width: 36% !important;
    resize: none;
  }
}
.lc-card,
.pane {
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.lc-card-head {
  padding: 0 0.85rem;
  min-height: 2.35rem;
  background: var(--color-surface-muted);
  border-bottom: 1px solid var(--color-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-weight: 600;
  font-size: 0.86rem;
  color: var(--color-text);
}
.lc-subbar {
  padding: 0.3rem 0.85rem;
  border-bottom: 1px solid var(--color-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.82rem;
  color: var(--color-text-muted);
  background: var(--color-surface);
}
.lc-tabs {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  height: 100%;
}
.lc-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.45rem 0.65rem;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--color-text-muted);
  border-bottom: 2px solid transparent;
}
.lc-tab.active {
  color: var(--color-text-strong);
  border-bottom-color: var(--color-primary);
}
.lc-tab:hover {
  text-decoration: none;
  color: var(--color-text-strong);
}
.lc-meta-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin: 0.5rem 0 0.85rem;
}
.lc-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.15rem 0.55rem;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 600;
  background: var(--color-surface-muted);
  border: 1px solid var(--color-border);
  color: var(--color-text-muted);
}
.lc-card-body {
  padding: 1rem 1.2rem;
  overflow: auto;
  flex: 1;
  min-height: 0;
}
.lc-section-title {
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--color-text);
  margin: 1.1rem 0 0.5rem;
  padding-top: 0.85rem;
  border-top: 1px solid var(--color-border);
}
.lc-editor-form {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
.lc-editor-body {
  display: flex;
  flex: 1;
  min-height: 18rem;
  overflow: hidden;
  background: var(--color-surface);
}
.lc-gutter {
  width: 2.75rem;
  padding: 0.75rem 0.5rem 0.75rem 0.25rem;
  text-align: right;
  font-family: var(--font-mono);
  font-size: 0.88rem;
  line-height: 1.55;
  color: var(--color-text-muted);
  background: var(--color-surface);
  user-select: none;
  overflow: hidden;
  white-space: pre;
}
.lc-editor-form textarea.code-editor {
  flex: 1;
  min-height: 18rem;
  resize: none;
  padding: 0.75rem 0.85rem 0.75rem 0.35rem;
  background: var(--color-surface);
  border: none;
}
.lc-card-foot {
  padding: 0.38rem 0.85rem;
  border-top: 1px solid var(--color-border);
  background: var(--color-surface);
  font-size: 0.8rem;
  color: var(--color-text-muted);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.cpp-comment { color: #526477; }
.cpp-directive { color: #854d0e; }
.cpp-string { color: #166534; }
.cpp-number { color: #9a3412; }
.cpp-keyword { color: #6b21a8; }
.cpp-type { color: #1d4ed8; }
.cpp-editor-surface {
  position: relative;
  display: flex;
  flex: 1;
  min-width: 0;
  isolation: isolate;
}
.cpp-editor-preview {
  position: absolute;
  inset: 0;
  overflow: hidden;
  margin: 0;
  padding: 0.75rem 0.85rem 0.75rem 0.35rem;
  pointer-events: none;
  color: var(--color-text-strong);
  font: 0.88rem/1.55 var(--font-mono);
  tab-size: 2;
}
.lc-editor-form .cpp-editor-surface textarea.code-editor {
  z-index: 1;
  color: transparent;
  background: transparent;
  caret-color: var(--color-text-strong);
}
.cpp-editor-surface textarea::selection {
  color: transparent;
  background: rgba(13, 148, 136, 0.22);
}
.cpp-editor-surface:focus-within { box-shadow: inset 0 0 0 2px var(--color-primary); }

/* Review workspace. */
.pane h2 {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--color-surface);
}
.pane .lc-card-head h2,
.review-tests .lc-card-head h2 {
  margin: 0;
  background: transparent;
  cursor: default;
}
.review-body h1 { font-size: 1.35rem; }
.review-meta {
  margin: 0.25rem 0;
  overflow-wrap: anywhere;
}
.review-body h2 {
  margin: 1rem 0 0.55rem;
  padding: 0.55rem 0;
  font-size: 1rem;
  border-top: 1px solid var(--color-border);
}
.review-body { scroll-padding-top: 3rem; }
.verdicts .lc-tab { cursor: default; }
.review-statement {
  margin-top: 0.8rem;
  padding: 0.55rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-muted);
}
.review-statement summary {
  cursor: pointer;
  font-weight: 600;
}
.review-statement .statement-body { margin-top: 0.5rem; }
.review-stack {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
  min-height: 0;
}
.review-stack > .source {
  flex: 0 0 auto;
  height: clamp(15rem, 48dvh, 28rem);
  min-height: 12rem;
  max-height: 72dvh;
  resize: vertical;
}
.review-stack .review-code { min-height: 0; }
.review-tests { flex: 1; min-height: 6rem; }
@media (min-width: 1024px) {
  .review-stack > .source {
    height: 72%;
    max-height: calc(100% - 6.5rem);
  }
}
body:has(#workspace-height-even:checked) .review-stack > .source {
  height: 22dvh !important;
  resize: none;
}
@media (min-width: 1024px) {
  body:has(#workspace-height-even:checked) .review-stack > .source {
    height: calc(50% - 0.25rem) !important;
  }
}
.review-tests .test-strip { margin-top: 0; }
.review-table { overflow: auto; }
.review-code {
  padding: 0.75rem 0.85rem;
  min-height: 14rem;
}
.review-table:focus-visible,
.review-code:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: -2px;
}
.pager {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  margin: 0;
  flex-wrap: wrap;
}
.pager a,
.pager button {
  display: inline-grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  padding: 0;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-muted);
  color: var(--color-text);
}
.pager button:disabled { opacity: 0.45; cursor: default; }
.pager-progress { margin-left: 0.25rem; font-size: 0.8rem; color: var(--color-text-muted); }
.pager a:hover {
  text-decoration: none;
  border-color: var(--color-primary);
  background: var(--color-primary-light);
}
.test-strip {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  margin-top: 0.45rem;
}
table.vtable {
  font-size: 0.88rem;
  min-width: 26rem;
}
table.vtable th,
table.vtable td {
  padding: 0.55rem 0.6rem;
  overflow-wrap: anywhere;
}
table.vtable ul {
  margin: 0;
  padding-left: 1.1rem;
}
table.vtable textarea {
  min-height: 2.75rem;
}
table.vtable .decision-form { min-width: 7.5rem; }
table.vtable select,
table.vtable button {
  margin-top: 0.25rem;
}
@media (max-width: 1023px) {
  .review-code { max-height: 32rem; }
}
table.code {
  width: auto;
  min-width: 100%;
  font: 0.85rem/1.45 var(--font-mono);
}
table.code td {
  padding: 0.08rem 0.55rem;
  border-bottom: 0;
}
table.code .ln {
  width: 1%;
  color: var(--color-text-muted);
  text-align: right;
  user-select: none;
  background: var(--color-surface-muted);
  border-right: 1px solid var(--color-border);
}
table.code .src {
  white-space: pre;
}
table.code tr.hl {
  background: var(--color-accent-bg);
}
table.code tr.hl .ln {
  background: #FDE68A;
  color: var(--color-warning);
  font-weight: 700;
}
table.code tr:target {
  background: var(--color-surface-tint);
  outline: 2px solid var(--color-primary);
}

.table-wrap {
  overflow-x: auto;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
  margin-bottom: 1.25rem;
}
table {
  border-collapse: collapse;
  width: 100%;
  font-size: 0.93rem;
}
th, td {
  border-bottom: 1px solid var(--color-border);
  padding: 0.65rem 0.85rem;
  text-align: left;
  vertical-align: top;
}
tbody tr:last-child td { border-bottom: none; }
tbody tr:hover { background: var(--color-surface-muted); }
th {
  background: var(--color-surface-muted);
  color: var(--color-text-muted);
  font-weight: 600;
  font-size: 0.82rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  white-space: nowrap;
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.18rem 0.55rem;
  border-radius: 999px;
  font-size: 0.8rem;
  font-weight: 600;
  white-space: nowrap;
}
.pass { background: var(--color-success-bg); color: var(--color-success); }
.violation { background: var(--color-danger-bg); color: var(--color-danger); }
.unsure { background: var(--color-warning-bg); color: var(--color-warning); }
.pending { background: var(--color-neutral-bg); color: var(--color-neutral); }
.kind-ban { background: #E0F2FE; color: #0369A1; }
.kind-model { background: var(--color-accent-bg); color: #92400E; }

.muted { color: var(--color-text-muted); font-size: 0.9rem; }

.error, .notice {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  padding: 0.85rem 1rem;
  border-radius: var(--radius-md);
  margin-bottom: 1rem;
  font-size: 0.93rem;
}
.error {
  background: var(--color-danger-bg);
  color: var(--color-danger);
  border: 1px solid #FCA5A5;
}
.notice {
  background: var(--color-primary-light);
  color: var(--color-text);
  border: 1px solid var(--color-border-teal);
  border-left: 4px solid var(--color-primary);
}
.alert-icon {
  flex-shrink: 0;
  margin-top: 0.1rem;
}

label {
  display: block;
  margin-top: 0.9rem;
  margin-bottom: 0.35rem;
  font-weight: 600;
  font-size: 0.92rem;
  color: var(--color-text);
}
input[type=text], input[type=datetime-local], input[type=file], select, textarea {
  width: 100%;
  padding: 0.55rem 0.75rem;
  font: inherit;
  font-size: 0.95rem;
  color: var(--color-text-strong);
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  transition: border-color 150ms ease, box-shadow 150ms ease;
}
input:focus, select:focus, textarea:focus {
  border-color: var(--color-primary);
}
textarea { min-height: 7.5rem; resize: vertical; }

.code-editor-wrap {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--color-surface-muted);
}
.code-editor-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.45rem 0.75rem;
  background: var(--color-neutral-bg);
  border-bottom: 1px solid var(--color-border);
  font-size: 0.8rem;
  color: var(--color-neutral);
  font-weight: 600;
}
.editor-stats {
  font-family: var(--font-mono);
  font-weight: 500;
}
textarea.code-editor {
  border: none;
  border-radius: 0;
  font-family: var(--font-mono);
  font-size: 0.88rem;
  line-height: 1.55;
  tab-size: 2;
  min-height: 18rem;
  background: var(--color-surface-muted);
  color: var(--color-text-strong);
}
textarea.code-editor:focus {
  outline: none;
  background: #FFFFFF;
}

button, .btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  font: inherit;
  font-weight: 600;
  font-size: 0.92rem;
  padding: 0.52rem 1rem;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  cursor: pointer;
  text-decoration: none;
  transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
}
button:hover, .btn:hover { text-decoration: none; }
button[type=submit], .btn-primary {
  background: var(--color-primary);
  color: #FFFFFF;
}
button[type=submit]:hover, .btn-primary:hover {
  background: var(--color-primary-hover);
}
.btn-secondary {
  background: var(--color-surface);
  color: var(--color-text);
  border-color: var(--color-border);
}
.btn-secondary:hover {
  background: var(--color-surface-muted);
  border-color: var(--color-primary);
}
.btn-accent {
  background: var(--color-accent);
  color: #FFFFFF;
}
.btn-accent:hover { background: #B45309; }
.btn-sm {
  padding: 0.35rem 0.7rem;
  font-size: 0.84rem;
}

code {
  font-family: var(--font-mono);
  font-size: 0.88em;
  background: var(--color-neutral-bg);
  color: var(--color-text-strong);
  padding: 0.1rem 0.35rem;
  border-radius: 4px;
}

ul.tabs {
  display: flex;
  gap: 0.4rem;
  list-style: none;
  padding: 0.25rem;
  margin: 0 0 1rem;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  width: fit-content;
}
ul.tabs a {
  display: inline-block;
  padding: 0.4rem 0.85rem;
  border-radius: var(--radius-sm);
  color: var(--color-text-muted);
  font-weight: 600;
  font-size: 0.9rem;
}
ul.tabs a:hover {
  text-decoration: none;
  color: var(--color-text);
  background: var(--color-surface-muted);
}
ul.tabs a[aria-current=page] {
  background: var(--color-primary);
  color: #FFFFFF;
}

.evidence-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.evidence-item {
  display: flex;
  align-items: baseline;
  gap: 0.45rem;
  font-size: 0.85rem;
  background: var(--color-surface-muted);
  border-left: 3px solid var(--color-accent);
  padding: 0.25rem 0.5rem;
  border-radius: 4px;
}
.evidence-line {
  font-family: var(--font-mono);
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--color-text-muted);
  white-space: nowrap;
}

.login-shell {
  max-width: 28rem;
  margin: 3rem auto;
}
.token-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.5rem;
}
.token-chip {
  font-family: var(--font-mono);
  font-size: 0.8rem;
  padding: 0.25rem 0.55rem;
  background: var(--color-surface-muted);
  color: var(--color-text);
  border: 1px solid var(--color-border);
  border-radius: 999px;
}
.token-chip:hover {
  background: var(--color-surface-tint);
  border-color: var(--color-primary);
}

.decision-form {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 13rem;
}
.decision-form textarea {
  min-height: 3.2rem;
  font-family: var(--font-mono);
  font-size: 0.82rem;
}

.statement-body {
  white-space: pre-wrap;
  line-height: 1.65;
  color: var(--color-text-strong);
}

.btn-ghost-list {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  background: transparent;
  border: none;
  color: var(--color-text-strong);
  padding: 0.35rem 0.6rem;
  border-radius: var(--radius-sm);
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
}
.btn-ghost-list:hover {
  background: var(--color-neutral-bg);
}

.drawer-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 23, 42, 0.35);
  z-index: 40;
  opacity: 0;
  pointer-events: none;
  transition: opacity 180ms ease;
}
.drawer-backdrop.open {
  opacity: 1;
  pointer-events: auto;
}
.drawer-panel {
  position: fixed;
  top: 0;
  left: 0;
  bottom: 0;
  width: 24rem;
  max-width: 90vw;
  background: var(--color-surface);
  border-right: 1px solid var(--color-border);
  box-shadow: 4px 0 24px rgba(15, 23, 42, 0.16);
  z-index: 50;
  display: flex;
  flex-direction: column;
  transform: translateX(-100%);
  transition: transform 200ms ease;
}
.drawer-panel.open {
  transform: translateX(0);
}
.drawer-panel[popover] {
  inset: 0 auto 0 0;
  height: 100dvh;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  border-right: 1px solid var(--color-border);
  color: var(--color-text-strong);
  transform: none;
}
.drawer-panel[popover]:not(:popover-open) { display: none; }
.drawer-panel[popover]:popover-open { animation: drawer-enter 200ms ease-out; }
.drawer-panel[popover]::backdrop {
  background: rgba(15, 23, 42, 0.35);
  pointer-events: none;
}
@keyframes drawer-enter {
  from { transform: translateX(-100%); }
  to { transform: translateX(0); }
}
.drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.85rem 1rem;
  border-bottom: 1px solid var(--color-border);
}
.drawer-title {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 1.15rem;
  font-weight: 700;
  color: var(--color-text-strong);
}
.drawer-title:hover {
  text-decoration: none;
  color: var(--color-primary);
}
.drawer-search-wrap {
  padding: 0.75rem 1rem 0.5rem;
}
.drawer-search {
  width: 100%;
  padding: 0.45rem 0.75rem;
  font: inherit;
  font-size: 0.88rem;
  background: var(--color-surface-muted);
  border: 1px solid var(--color-border);
  border-radius: 999px;
}
.drawer-list {
  flex: 1;
  overflow: auto;
  padding: 0.35rem 0.75rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.drawer-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  padding: 0.6rem 0.75rem;
  border-radius: var(--radius-sm);
  color: var(--color-text-strong);
  font-size: 0.9rem;
  font-weight: 500;
}
.drawer-item:hover {
  text-decoration: none;
  background: var(--color-surface-muted);
}
.drawer-item.active {
  background: var(--color-text-strong);
  color: #FFFFFF;
  font-weight: 600;
}
.drawer-item.active .muted {
  color: #CBD5E1;
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition: none !important; }
  .drawer-panel[popover]:popover-open { animation: none; }
}
`;

/**
 * @param {{ stacked?: boolean }} [options]
 * @returns {string}
 */
export function workspaceSizeOptions({ stacked = false } = {}) {
  return `<details class="workspace-size">
    <summary class="btn btn-secondary btn-sm">Kích thước khung</summary>
    <div class="account-panel">
      <p class="muted">Chọn «Kéo tự do» để dùng tay kéo ở góc dưới khung.</p>
      <fieldset class="workspace-width">
        <legend>Chiều ngang</legend>
        <label><input type="radio" name="workspace-width" checked> Kéo tự do</label>
        <label><input type="radio" name="workspace-width" id="workspace-width-even"> Chia đều</label>
        <label><input type="radio" name="workspace-width" id="workspace-width-code"> Ưu tiên mã nguồn</label>
      </fieldset>
      ${
        stacked
          ? `<fieldset class="workspace-height">
        <legend>Chiều dọc</legend>
        <label><input type="radio" name="workspace-height" checked> Kéo tự do</label>
        <label><input type="radio" name="workspace-height" id="workspace-height-even"> Thu gọn mã nguồn</label>
      </fieldset>`
          : ''
      }
    </div>
  </details>`;
}

const ENHANCE_SCRIPT = `
<script>
(() => {
  ${tokenizeCpp.toString()}
  ${cppTokenLines.toString()}

  const paintCpp = (element, tokens) => {
    const fragment = document.createDocumentFragment();
    for (const { kind, text } of tokens) {
      if (kind) {
        const span = document.createElement('span');
        span.className = 'cpp-' + kind;
        span.textContent = text;
        fragment.append(span);
      } else {
        fragment.append(document.createTextNode(text));
      }
    }
    element.replaceChildren(fragment);
  };

  document.querySelectorAll('.lc-code-readonly table.code').forEach((table) => {
    const cells = Array.from(table.querySelectorAll('.src'));
    const lines = cppTokenLines(cells.map((cell) => cell.textContent || '').join('\\n'));
    cells.forEach((cell, index) => paintCpp(cell, lines[index] || []));
  });

  const sourceArea = document.querySelector('textarea[name="sourceCode"]');
  if (sourceArea) {
    const surface = document.createElement('div');
    const preview = document.createElement('pre');
    surface.className = 'cpp-editor-surface';
    preview.className = 'cpp-editor-preview';
    preview.setAttribute('aria-hidden', 'true');
    sourceArea.before(surface);
    surface.append(preview, sourceArea);
    sourceArea.wrap = 'off';
    const syncScroll = () => {
      preview.scrollTop = sourceArea.scrollTop;
      preview.scrollLeft = sourceArea.scrollLeft;
    };
    let lastValue;
    const updateHighlight = () => {
      if (sourceArea.value === lastValue) return;
      lastValue = sourceArea.value;
      paintCpp(preview, tokenizeCpp(lastValue + '\\n'));
      syncScroll();
    };
    sourceArea.addEventListener('input', updateHighlight);
    sourceArea.addEventListener('scroll', syncScroll);
    sourceArea.addEventListener('keyup', updateHighlight);
    updateHighlight();
  }

  document.querySelectorAll('[data-fill-token]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById('token');
      if (input) {
        input.value = btn.getAttribute('data-fill-token') || '';
        input.focus();
      }
    });
  });

  document.querySelectorAll('textarea.code-editor').forEach((area) => {
    const card = area.closest('.lc-card, .code-editor-wrap');
    const stats = card?.querySelector('.editor-stats');
    const gutter = card?.querySelector('.lc-gutter');
    const updateStats = () => {
      const text = area.value;
      const lines = text.length === 0 ? 1 : text.split(/\\r?\\n/).length;
      if (gutter) {
        gutter.textContent = Array.from({ length: lines }, (_, i) => i + 1).join('\\n');
      }
      if (!stats) return;
      const before = text.slice(0, area.selectionStart || 0).split(/\\r?\\n/);
      const ln = before.length;
      const col = (before[before.length - 1] || '').length + 1;
      const bytes = new TextEncoder().encode(text).length;
      stats.textContent = 'Ln ' + ln + ', Col ' + col + ' · ' + bytes + ' byte';
    };
    area.addEventListener('input', updateStats);
    area.addEventListener('click', updateStats);
    area.addEventListener('keyup', updateStats);
    area.addEventListener('scroll', () => {
      if (gutter) gutter.scrollTop = area.scrollTop;
    });
    area.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const start = area.selectionStart;
        const end = area.selectionEnd;
        area.value = area.value.slice(0, start) + '  ' + area.value.slice(end);
        area.selectionStart = area.selectionEnd = start + 2;
        updateStats();
      }
    });
    updateStats();
  });

  const fileInput = document.getElementById('tests');
  const fileSummary = document.getElementById('tests-summary');
  if (fileInput && fileSummary) {
    fileInput.addEventListener('change', () => {
      const count = fileInput.files ? fileInput.files.length : 0;
      fileSummary.textContent = count === 0 ? 'Chưa chọn file nào' : 'Đã chọn ' + count + ' file test';
    });
  }

  const drawer = document.getElementById('lab-drawer');
  const backdrop = document.getElementById('lab-drawer-backdrop');
  const openBtn = document.querySelector('[data-drawer-open]');
  const setDrawer = (isOpen) => {
    if (!drawer || !backdrop) return;
    drawer.classList.toggle('open', isOpen);
    backdrop.classList.toggle('open', isOpen);
    drawer.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
    if (openBtn) openBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    if (isOpen) document.getElementById('drawer-lab-search')?.focus();
  };
  if (openBtn) openBtn.addEventListener('click', () => setDrawer(true));
  if (backdrop) backdrop.addEventListener('click', () => setDrawer(false));
  document.querySelectorAll('[data-drawer-close]').forEach((btn) => {
    btn.addEventListener('click', () => setDrawer(false));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && drawer?.classList.contains('open')) setDrawer(false);
  });

  const searchInput = document.getElementById('drawer-lab-search');
  if (searchInput && drawer) {
    searchInput.addEventListener('input', () => {
      const q = searchInput.value.trim().toLowerCase();
      drawer.querySelectorAll('.drawer-item').forEach((item) => {
        const text = (item.textContent || '').toLowerCase();
        item.style.display = text.includes(q) ? '' : 'none';
      });
    });
  }
})();
</script>`;

/**
 * @param {{ title: string, user?: SessionUser | null, body: string, wide?: boolean, full?: boolean, hideBrandText?: boolean, headerNav?: string, headerCenter?: string }} input
 * @returns {string}
 */
export function layout({
  title,
  user = null,
  body,
  wide = false,
  full = false,
  hideBrandText = false,
  headerNav = '',
  headerCenter = '',
}) {
  const homeHref = user === null ? '/' : user.role === 'student' ? '/student' : '/ta';
  const brandLabel = hideBrandText ? '' : '<span>LeeTKOB</span>';
  const initials = user?.name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toUpperCase();
  const nav =
    user === null
      ? `<div class="topbar-inner">
           <a class="brand" href="/">
             <span class="brand-icon" aria-hidden="true">
               <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
             </span>
             <span>LeeTKOB</span>
           </a>
         </div>`
      : `<div class="topbar-inner">
           <div style="display:flex; align-items:center; gap:0.5rem;">
             <a class="brand" href="${homeHref}" aria-label="LeeTKOB">
               <span class="brand-icon" aria-hidden="true">
                 <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>
               </span>
               ${brandLabel}
             </a>
             ${headerNav}
           </div>
           ${headerCenter ? `<div>${headerCenter}</div>` : ''}
           <details class="account-menu">
             <summary class="account-avatar" aria-label="Tài khoản của ${escapeHtml(user.name)}">${escapeHtml(initials || '?')}</summary>
             <div class="account-panel">
               <strong>${escapeHtml(user.name)}</strong>
               <span class="role-tag">${escapeHtml(user.role)}</span>
               <form method="post" action="/logout"><button type="submit" class="btn-secondary btn-sm">Đăng xuất</button></form>
             </div>
           </details>
         </div>`;

  const mainClass = full ? ' class="lc-main"' : wide ? ' class="wide"' : '';

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · LeeTKOB</title>
<style>${CSS}</style>
</head>
<body>
<header class="topbar">${nav}</header>
<main${mainClass}>${body}</main>
${ENHANCE_SCRIPT}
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
    body: `<div class="card">
      <h1>Lỗi ${status}</h1>
      <div class="error" role="alert">${escapeHtml(message)}</div>
      <p><a class="btn btn-secondary" href="${escapeHtml(backTo)}">${backTo === '/' ? 'Về trang chủ' : '← Quay lại'}</a></p>
    </div>`,
  });
  sendHtml(res, status, html);
}
