#!/usr/bin/env node
/**
 * PA5 C4 load test CLI. See load/README.md for every variable.
 *
 *   LOAD_BASE_URL=https://... LOAD_TA_TOKEN=... LOAD_ACCOUNTS_FILE=accounts.txt \
 *   node load/run.js > report.json
 *
 * Accounts come from LOAD_ACCOUNTS (inline, for a container) or
 * LOAD_ACCOUNTS_FILE. Each entry is `name,token` or `token`. Tokens are never
 * printed. Without LOAD_LAB_ID, the TA account creates a fresh lab first.
 *
 * The JSON report goes to stdout, a short summary to stderr. Ctrl+C stops the
 * run early and still prints the report.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createFreshLab, readLabFixture } from './lab.js';
import { parseAccounts, runLoad } from './lib.js';

const DEFAULT_FIXTURE = join(import.meta.dirname, 'fixtures', 'merge-sort');

/** @param {string} name @returns {string | undefined} */
function optional(name) {
  const value = process.env[name]?.trim();
  return value === undefined || value === '' ? undefined : value;
}

/** @param {string} name @returns {string} */
function required(name) {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') {
    console.error(`Missing ${name}. See load/README.md.`);
    process.exit(2);
  }
  return value.trim();
}

/** @param {string} name @param {number} fallback @returns {number} */
function numberEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) {
    console.error(`${name} must be a non-negative number.`);
    process.exit(2);
  }
  return value;
}

async function main() {
  const baseUrl = required('LOAD_BASE_URL');
  const fixtureDir = optional('LOAD_FIXTURE_DIR') ?? DEFAULT_FIXTURE;

  const inline = optional('LOAD_ACCOUNTS');
  const accounts = parseAccounts(
    inline ?? (await readFile(required('LOAD_ACCOUNTS_FILE'), 'utf8')),
  );
  if (accounts.length === 0) {
    console.error('No accounts in LOAD_ACCOUNTS or LOAD_ACCOUNTS_FILE.');
    process.exit(2);
  }
  const sourceCode = await readFile(
    optional('LOAD_SOURCE_FILE') ?? join(fixtureDir, 'solution.cpp'),
    'utf8',
  );

  let labId;
  const labRaw = optional('LOAD_LAB_ID');
  if (labRaw !== undefined) {
    labId = Number(labRaw);
    if (!Number.isSafeInteger(labId) || labId <= 0) {
      console.error('LOAD_LAB_ID must be a positive integer.');
      process.exit(2);
    }
  } else {
    const taToken = optional('LOAD_TA_TOKEN');
    if (taToken === undefined) {
      console.error('Set LOAD_LAB_ID, or LOAD_TA_TOKEN to create a fresh lab for this run.');
      process.exit(2);
    }
    const stamp = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
    const fixture = await readLabFixture(fixtureDir, `Load run ${stamp}`);
    labId = await createFreshLab({
      baseUrl,
      taToken,
      fixture,
      deadline: new Date(Date.now() + 24 * 60 * 60_000),
    });
    console.error(`Created fresh lab ${labId} ("${fixture.title}")`);
  }

  const controller = new AbortController();
  process.once('SIGINT', () => {
    console.error('Stopping early, collecting the report...');
    controller.abort();
  });

  console.error(`Submitting ${accounts.length} solutions to lab ${labId} at ${baseUrl}`);
  const report = await runLoad({
    baseUrl,
    labId,
    accounts,
    sourceCode,
    spreadMs: numberEnv('LOAD_SPREAD_MS', 10_000),
    // Stop a little before 15 minutes so the report is printed inside the window.
    deadlineMs: numberEnv('LOAD_DEADLINE_MS', 14.5 * 60_000),
    pollMs: numberEnv('LOAD_POLL_MS', 2_000),
    signal: controller.signal,
    observerToken: process.env.LOAD_OBSERVER_TOKEN?.trim(),
  });

  process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  const dup =
    report.duplicates.accountsWithSeveralSubmissions.length +
    report.duplicates.idsSharedAcrossAccounts.length;
  console.error(
    [
      `first request ${report.firstRequestAt}, last first request after ${report.sendWindowMs} ms`,
      `accepted ${report.accepted}/${report.accounts}, judged ${report.judged}, error ${report.errored}, pending ${report.pending}, lost ${report.lost}, duplicates ${dup}`,
      `latency p50 ${report.latencyMs.p50} ms, p95 ${report.latencyMs.p95} ms, drained in ${report.drainMs} ms`,
      `5xx ${report.requests.http5xx}, network errors ${report.requests.networkErrors}, 429 retries ${report.requests.retries429}`,
      report.labNotFresh.length > 0
        ? `WARNING: ${report.labNotFresh.length} accounts already had submissions in this lab; use a new lab per run`
        : 'lab was fresh for every account',
      report.serverSummary === null
        ? 'server summary skipped (set LOAD_OBSERVER_TOKEN for model calls and cost)'
        : `server summary HTTP ${report.serverSummary.status}`,
    ].join('\n'),
  );
}

await main();
