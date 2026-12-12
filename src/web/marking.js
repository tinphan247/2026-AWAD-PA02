/**
 * Optional Render-only mapping. Keep public demo aliases as the stable store
 * identifiers, never feed a private login value to the Postgres seed.
 * @param {string | undefined} raw
 */
export function markingAccounts(raw) {
  if (raw === undefined) return null;
  const invalid = () => new Error('Invalid MARKING_ACCOUNTS configuration');
  let entries;
  try {
    entries = JSON.parse(raw);
  } catch {
    throw invalid();
  }
  if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw invalid();
  const aliases = Object.keys(entries);
  if (!['admin-token', 'ta1-token', 'sv1-token', 'sv2-token'].every((k) => aliases.includes(k)))
    throw invalid();
  /** @type {Map<string,string>} */
  const accounts = new Map();
  for (const [alias, value] of Object.entries(entries)) {
    if (
      typeof value !== 'string' ||
      !/^[A-Za-z0-9_-]{24,128}$/.test(value) ||
      accounts.has(value) ||
      aliases.includes(value)
    )
      throw invalid();
    accounts.set(value, alias);
  }
  return accounts;
}
