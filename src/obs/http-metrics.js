/**
 * In-memory 1-minute HTTP metrics aggregator (PA5_PLAN.md G3).
 * Flushes to Postgres only when non-empty so idle deployments incur 0 DB queries.
 */

/**
 * @typedef {{
 *   bucketTs: string,
 *   routeGroup: string,
 *   method: string,
 *   reqCount: number,
 *   err4xxCount: number,
 *   err5xxCount: number,
 *   latencySumMs: number,
 *   latencyMaxMs: number,
 * }} HttpMetricBucket
 */

/**
 * Collapse numeric path segments to `:id` so metrics stay bounded in cardinality.
 *
 * @param {string} pathname
 * @returns {string}
 */
export function normalizeRouteGroup(pathname) {
  return pathname
    .split('/')
    .map((segment) => (/^\d+$/.test(segment) ? ':id' : segment))
    .join('/');
}

/**
 * @param {{
 *   store?: { recordHttpMetrics?: (buckets: HttpMetricBucket[]) => Promise<void> | void } | null,
 *   flushIntervalMs?: number,
 *   now?: () => Date,
 * }} [options]
 */
export function createHttpMetricsCollector({
  store = null,
  flushIntervalMs = 10_000,
  now = () => new Date(),
} = {}) {
  /** @type {Map<string, HttpMetricBucket>} */
  const buffer = new Map();

  /**
   * @param {{ method: string, pathname: string, statusCode: number, durationMs: number }} entry
   */
  function record({ method, pathname, statusCode, durationMs }) {
    const ms = now().getTime();
    const bucketTs = new Date(Math.floor(ms / 60_000) * 60_000).toISOString();
    const routeGroup = normalizeRouteGroup(pathname);
    const upperMethod = method.toUpperCase();
    const key = `${bucketTs}|${routeGroup}|${upperMethod}`;
    const safeDuration = Math.max(0, Math.round(durationMs));

    const existing = buffer.get(key) ?? {
      bucketTs,
      routeGroup,
      method: upperMethod,
      reqCount: 0,
      err4xxCount: 0,
      err5xxCount: 0,
      latencySumMs: 0,
      latencyMaxMs: 0,
    };
    existing.reqCount += 1;
    if (statusCode >= 400 && statusCode < 500) existing.err4xxCount += 1;
    if (statusCode >= 500) existing.err5xxCount += 1;
    existing.latencySumMs += safeDuration;
    if (safeDuration > existing.latencyMaxMs) existing.latencyMaxMs = safeDuration;
    buffer.set(key, existing);
  }

  async function flush() {
    if (buffer.size === 0) return;
    const batch = [...buffer.values()];
    buffer.clear();
    if (store === null || typeof store.recordHttpMetrics !== 'function') return;
    try {
      await store.recordHttpMetrics(batch);
    } catch {
      // Restore unsent buckets (bounded) so transient DB errors do not drop metrics.
      for (const b of batch) {
        if (buffer.size >= 2000) break;
        const key = `${b.bucketTs}|${b.routeGroup}|${b.method}`;
        const cur = buffer.get(key);
        if (cur) {
          cur.reqCount += b.reqCount;
          cur.err4xxCount += b.err4xxCount;
          cur.err5xxCount += b.err5xxCount;
          cur.latencySumMs += b.latencySumMs;
          cur.latencyMaxMs = Math.max(cur.latencyMaxMs, b.latencyMaxMs);
        } else {
          buffer.set(key, b);
        }
      }
    }
  }

  /** @type {ReturnType<typeof setInterval> | null} */
  let timer = null;
  if (flushIntervalMs > 0) {
    timer = setInterval(() => {
      if (buffer.size > 0) {
        void flush();
      }
    }, flushIntervalMs);
    timer.unref();
  }

  async function close() {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
    await flush();
  }

  return { record, flush, close };
}
