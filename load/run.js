#!/usr/bin/env node
/**
 * PA5 C4 load test CLI.
 *
 *   LOAD_BASE_URL=https://... LOAD_LAB_ID=12 LOAD_ACCOUNTS_FILE=accounts.txt \
 *   LOAD_SOURCE_FILE=solution.cpp node load/run.js > report.json
 *
 * accounts.txt: one account per line, `name,token` or just `token`. Lines
 * starting with # are ignored. Tokens are never printed.
 *
 * The JSON report goes to stdout, a short summary to stderr. Ctrl+C stops the
 * run early and still prints the report.
 */
import { readFile } from 'node:fs/promises';
import { parseAccounts, runLoad } from './lib.js';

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
  const labId = Number(required('LOAD_LAB_ID'));
  if (!Number.isSafeInteger(labId) || labId <= 0) {
    console.error('LOAD_LAB_ID must be a positive integer.');
    process.exit(2);
  }
  const accounts = parseAccounts(await readFile(required('LOAD_ACCOUNTS_FILE'), 'utf8'));
  const sourceCode = await readFile(required('LOAD_SOURCE_FILE'), 'utf8');
  if (accounts.length === 0) {
    console.error('LOAD_ACCOUNTS_FILE has no accounts.');
    process.exit(2);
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
