-- LeeTKOB PA#5 jobs.queued_at for accurate per-attempt queue wait (PA5_PLAN.md §4 G2).
-- Separate from 005_trace_spans.sql so databases that already ran 005 still receive queued_at.

ALTER TABLE jobs
  ADD COLUMN IF NOT EXISTS queued_at timestamptz;

UPDATE jobs
  SET queued_at = created_at
  WHERE queued_at IS NULL;

ALTER TABLE jobs
  ALTER COLUMN queued_at SET DEFAULT now(),
  ALTER COLUMN queued_at SET NOT NULL;
