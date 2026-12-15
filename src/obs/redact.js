/**
 * Redaction for operational logs and traces (AGENTS.md + PA5_PLAN.md G1).
 * Never let API keys, tokens, cookies, emails, student names/MSSV, source code,
 * or model prompts reach stdout logs or ops_logs.
 */

const SENSITIVE_KEY =
  /key|secret|password|cookie|authorization|source|code|prompt|email|name|mssv|identity|identities|statement|(?:^|_)tokens?$|auth.?token|session.?token|bearer.?token|access.?token/i;

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const GOOGLE_KEY_RE = /\bAIza[0-9A-Za-z_-]{20,}\b/g;
const URL_CRED_RE = /([a-z][a-z0-9+.-]*:\/\/[^:\s/]+:)([^@\s]+)(@)/gi;

const MAX_STRING_LEN = 300;

/**
 * Scrub inline secrets, emails, bearer tokens, and URL passwords from a string.
 *
 * @param {string} value
 * @returns {string}
 */
export function redactString(value) {
  let out = value
    .replace(URL_CRED_RE, '$1[REDACTED]$3')
    .replace(BEARER_RE, 'Bearer [REDACTED]')
    .replace(GOOGLE_KEY_RE, '[REDACTED_KEY]')
    .replace(EMAIL_RE, '[REDACTED_EMAIL]');
  if (out.length > MAX_STRING_LEN) {
    out = `${out.slice(0, MAX_STRING_LEN)}…[truncated]`;
  }
  return out;
}

/**
 * Recursively redact sensitive keys and string patterns.
 *
 * @param {unknown} value
 * @param {number} [depth]
 * @returns {any}
 */
export function redactFields(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return redactString(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (depth > 6) return '[TRUNCATED]';

  if (Array.isArray(value)) {
    return value.map((item) => redactFields(item, depth + 1));
  }

  if (typeof value === 'object') {
    /** @type {Record<string, any>} */
    const clean = {};
    for (const [key, entry] of Object.entries(value)) {
      if (SENSITIVE_KEY.test(key)) {
        clean[key] = '[REDACTED]';
      } else {
        clean[key] = redactFields(entry, depth + 1);
      }
    }
    return clean;
  }

  return String(value);
}
