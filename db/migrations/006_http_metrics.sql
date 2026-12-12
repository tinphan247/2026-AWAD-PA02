-- LeeTKOB PA#5 HTTP metrics buckets (PA5_PLAN.md §4 G3).
-- Additive-only: 1-minute aggregated request & error counters flushed only when
-- traffic occurs so Neon Postgres can scale to zero when idle.

CREATE TABLE http_metrics_1m (
  bucket_ts       timestamptz NOT NULL,
  route_group     text NOT NULL,
  method          text NOT NULL,
  req_count       int NOT NULL DEFAULT 0,
  err_4xx_count   int NOT NULL DEFAULT 0,
  err_5xx_count   int NOT NULL DEFAULT 0,
  latency_sum_ms  bigint NOT NULL DEFAULT 0,
  latency_max_ms  int NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket_ts, route_group, method)
);
