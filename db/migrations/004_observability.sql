-- LeeTKOB PA#5 observability (PA5_PLAN.md §4 G1, G2).
-- Additive-only: expands role check for read-only 'observer', adds trace_id on
-- submissions, and creates ops_logs for redacted web + worker structured logs.

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('admin', 'ta', 'student', 'observer'));

ALTER TABLE submissions
  ADD COLUMN trace_id text;
CREATE INDEX submissions_trace_id_idx ON submissions (trace_id) WHERE trace_id IS NOT NULL;

CREATE TABLE ops_logs (
  id            bigserial PRIMARY KEY,
  ts            timestamptz NOT NULL DEFAULT now(),
  level         text NOT NULL CHECK (level IN ('info', 'warn', 'error')),
  service       text NOT NULL CHECK (service IN ('web', 'worker')),
  event         text NOT NULL,
  trace_id      text,
  submission_id bigint REFERENCES submissions (id),
  lab_id        bigint REFERENCES labs (id),
  job_id        bigint REFERENCES jobs (id),
  attempt       int,
  fields_json   jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX ops_logs_submission_idx ON ops_logs (submission_id, ts ASC);
CREATE INDEX ops_logs_trace_idx ON ops_logs (trace_id, ts ASC);
CREATE INDEX ops_logs_ts_idx ON ops_logs (ts DESC);
