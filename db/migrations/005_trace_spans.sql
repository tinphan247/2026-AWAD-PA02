-- LeeTKOB PA#5 distributed tracing & latency timestamps (PA5_PLAN.md §4 G2, G3).
-- Additive-only: adds timestamps on submissions/jobs, failure metadata on
-- model_calls, and trace_spans for cross-service waterfall tracing.

ALTER TABLE submissions
  ADD COLUMN judging_started_at timestamptz,
  ADD COLUMN judged_at timestamptz;
CREATE INDEX submissions_created_at_idx ON submissions (created_at DESC);
CREATE INDEX submissions_lab_created_idx ON submissions (lab_id, created_at DESC);

ALTER TABLE jobs
  ADD COLUMN queued_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN claimed_at timestamptz,
  ADD COLUMN finished_at timestamptz;

ALTER TABLE model_calls
  ADD COLUMN attempt int NOT NULL DEFAULT 1,
  ADD COLUMN error_code text;
CREATE INDEX model_calls_created_at_idx ON model_calls (created_at DESC);
CREATE INDEX model_calls_submission_idx ON model_calls (submission_id);

CREATE TABLE trace_spans (
  id              bigserial PRIMARY KEY,
  trace_id        text NOT NULL,
  span_id         text NOT NULL,
  parent_span_id  text,
  submission_id   bigint REFERENCES submissions (id),
  job_id          bigint REFERENCES jobs (id),
  attempt         int NOT NULL DEFAULT 1,
  service         text NOT NULL CHECK (service IN ('web', 'worker')),
  stage           text NOT NULL,
  started_at      timestamptz NOT NULL,
  ended_at        timestamptz NOT NULL,
  duration_ms     int NOT NULL CHECK (duration_ms >= 0),
  status          text NOT NULL CHECK (status IN ('ok', 'error', 'timeout', 'skipped')),
  attributes_json jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX trace_spans_submission_idx ON trace_spans (submission_id, started_at ASC);
CREATE INDEX trace_spans_trace_idx ON trace_spans (trace_id, started_at ASC);
