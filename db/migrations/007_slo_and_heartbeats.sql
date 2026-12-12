-- LeeTKOB PA#5 SLO alerts & service version heartbeats (PA5_PLAN.md §4 G4, C1).
-- Additive-only: stores SLO alert transitions (firing/resolved) and web/worker
-- build SHA heartbeats for version verification.

CREATE TABLE slo_alerts (
  id                    bigserial PRIMARY KEY,
  slo_name              text NOT NULL DEFAULT 'judge_e2e_60s_95pct_15m',
  state                 text NOT NULL CHECK (state IN ('firing', 'resolved')),
  fired_at              timestamptz NOT NULL,
  resolved_at           timestamptz,
  window_start          timestamptz NOT NULL,
  window_end            timestamptz NOT NULL,
  sli_ratio             numeric(6, 4) NOT NULL,
  threshold_ratio       numeric(6, 4) NOT NULL DEFAULT 0.9500,
  eligible_count        int NOT NULL,
  good_count            int NOT NULL,
  bad_count             int NOT NULL,
  sample_submission_ids jsonb NOT NULL DEFAULT '[]',
  notified_via          text NOT NULL DEFAULT 'ops_log+dashboard',
  note                  text
);
CREATE INDEX slo_alerts_fired_idx ON slo_alerts (fired_at DESC);
CREATE UNIQUE INDEX slo_alerts_one_open_idx ON slo_alerts (slo_name) WHERE state = 'firing';

CREATE TABLE service_heartbeats (
  instance_id text PRIMARY KEY,
  service     text NOT NULL CHECK (service IN ('web', 'worker')),
  build_sha   text NOT NULL,
  started_at  timestamptz NOT NULL,
  seen_at     timestamptz NOT NULL,
  meta_json   jsonb NOT NULL DEFAULT '{}'
);
