/**
 * Create a fresh lab for one load run through the TA web form
 * (POST /ta/labs, multipart). A new lab per run keeps earlier submissions,
 * model calls and cost out of the run's numbers.
 */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const SESSION_COOKIE = 'leetkob_session';
const LAB_LOCATION = /\/ta\/labs\/(\d+)\/review(?:[/?#]|$)/;

/**
 * @typedef {object} LabFixture
 * @property {string} title
 * @property {string} statement
 * @property {string} constraints one per line, `text | deduction`
 * @property {{ name: string, content: string }[]} tests NN.in / NN.out files
 */

/**
 * Reads statement.md, constraints.txt and tests/ from a fixture folder.
 * @param {string} dir
 * @param {string} title
 * @returns {Promise<LabFixture>}
 */
export async function readLabFixture(dir, title) {
  const testDir = join(dir, 'tests');
  const names = (await readdir(testDir)).filter((name) => /\.(in|out)$/i.test(name)).sort();
  return {
    title,
    statement: await readFile(join(dir, 'statement.md'), 'utf8'),
    constraints: await readFile(join(dir, 'constraints.txt'), 'utf8'),
    tests: await Promise.all(
      names.map(async (name) => ({ name, content: await readFile(join(testDir, name), 'utf8') })),
    ),
  };
}

/**
 * @param {{
 *   baseUrl: string,
 *   taToken: string,
 *   fixture: LabFixture,
 *   deadline: Date,
 *   fetch?: typeof fetch,
 * }} options
 * @returns {Promise<number>} the new lab ID
 */
export async function createFreshLab({ baseUrl, taToken, fixture, deadline, fetch: doFetch }) {
  const form = new FormData();
  form.set('title', fixture.title);
  form.set('statement', fixture.statement);
  form.set('constraints', fixture.constraints);
  form.set('deadline', deadline.toISOString());
  for (const file of fixture.tests) {
    form.append('tests', new Blob([file.content], { type: 'text/plain' }), file.name);
  }

  const response = await (doFetch ?? globalThis.fetch)(baseUrl.replace(/\/+$/, '') + '/ta/labs', {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie: `${SESSION_COOKIE}=${encodeURIComponent(taToken)}` },
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  const match = LAB_LOCATION.exec(response.headers.get('location') ?? '');
  if (response.status < 300 || response.status >= 400 || match === null) {
    // The body is an HTML error page; the status is enough and leaks nothing.
    throw new Error(`Creating the run lab failed with HTTP ${response.status}.`);
  }
  return Number(match[1]);
}
