#!/usr/bin/env node
/**
 * Generate private login tokens for the load class (load-ta-token and
 * load01-token … load80-token). Prints JSON to stdout:
 *
 *   markingAccounts  entries to merge into the deployment's MARKING_ACCOUNTS
 *   loadTaToken      value for LOAD_TA_TOKEN
 *   loadAccounts     value for LOAD_ACCOUNTS
 *
 *   node load/make-tokens.js > load-tokens.json   # keep this file out of Git
 *
 * Not copied into the load image.
 */
import { randomBytes } from 'node:crypto';

/** @param {number} [count] */
export function makeLoadTokens(count = 80) {
  const token = () => randomBytes(24).toString('base64url'); // 32 characters
  const loadTaToken = token();
  /** @type {Record<string, string>} */
  const markingAccounts = { 'load-ta-token': loadTaToken };
  const accounts = [];
  for (let i = 1; i <= count; i += 1) {
    const n = String(i).padStart(2, '0');
    const value = token();
    markingAccounts[`load${n}-token`] = value;
    accounts.push(`load${n},${value}`);
  }
  return {
    markingAccounts,
    loadTaToken,
    loadAccounts: accounts.join(';'),
  };
}

if (process.argv[1] !== undefined && import.meta.filename === process.argv[1]) {
  process.stdout.write(JSON.stringify(makeLoadTokens(), null, 2) + '\n');
}
