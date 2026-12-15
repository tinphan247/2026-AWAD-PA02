import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext, Script } from 'node:vm';
import { pollScript, statusScript } from '../../src/web/status-client.js';

/** @param {()=>Promise<unknown>} fetch */
function fixture(fetch) {
  /** @type {Array<() => Promise<void>>} */
  const timers = [];
  /** @type {number[]} */
  const delays = [];
  /** @type {string[]} */
  const messages = [];
  /** @type {string[]} */
  const reports = [];
  const stop = runInNewContext(
    pollScript + "; watchJudge('17', d=>reports.push(d.status), m=>messages.push(m))",
    {
      fetch,
      AbortController,
      AbortSignal,
      reports,
      messages,
      setTimeout(fn = async () => {}, delay = 0) {
        timers.push(fn);
        delays.push(delay);
      },
      clearTimeout() {
        timers.length = 0;
      },
    },
  );
  return {
    stop,
    delays,
    messages,
    reports,
    tick: async () => {
      const fn = timers.shift();
      assert.ok(fn);
      await fn();
    },
    timers,
  };
}
test('judge polling backs off, follows a retry and stops at a result', async () => {
  new Script(statusScript);
  const states = ['queued', 'judging', 'queued', 'judged'];
  let count = 0;
  const f = fixture(async () => {
    if (++count === 2) throw Error();
    return Response.json({ id: 17, status: states.shift() });
  });
  for (let i = 0; i < 5; i++) await f.tick();
  assert.deepEqual(f.delays, [2000, 2000, 4000, 2000, 2000]);
  assert.deepEqual(f.reports, ['queued', 'judging', 'queued', 'judged']);
  assert.equal(f.timers.length, 0);
});
test('leaving a preview discards an outstanding response, even if fetch completes', async () => {
  const f = fixture(async () => Response.json({ id: 17, status: 'judged' }));
  const pending = f.tick();
  assert.equal(f.timers.length, 0);
  f.stop();
  await pending;
  assert.deepEqual(f.reports, []);
  assert.equal(f.timers.length, 0);
});
test('a terminal error, fast result or expired session stops polling', async () => {
  for (const res of [
    Response.json({ id: 17, status: 'error' }),
    Response.json({ id: 17, status: 'judged' }),
    new Response(null, { status: 401 }),
  ]) {
    const f = fixture(async () => res);
    await f.tick();
    assert.equal(f.timers.length, 0);
    if (res.status === 401) assert.match(f.messages[0] ?? '', /đăng nhập/);
  }
});
