-- One student request per published deduction (FAQ-13/14).
CREATE TABLE appeals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  submission_id bigint NOT NULL,
  constraint_id bigint NOT NULL,
  explanation text NOT NULL CHECK (btrim(explanation) <> ''),
  created_at timestamptz NOT NULL,
  UNIQUE (submission_id, constraint_id),
  FOREIGN KEY (submission_id, constraint_id) REFERENCES verdicts (submission_id, constraint_id)
);

-- A correction is a separate event. It cannot overwrite the TA's rejection.
CREATE TABLE appeal_events (
  appeal_id bigint NOT NULL REFERENCES appeals (id),
  action text NOT NULL CHECK (action IN ('accepted', 'rejected', 'corrected')),
  actor_id bigint NOT NULL REFERENCES users (id),
  reason text NOT NULL CHECK (btrim(reason) <> ''),
  decided_at timestamptz NOT NULL,
  before_score numeric(4,2) NOT NULL CHECK (before_score BETWEEN 0 AND 10),
  after_score numeric(4,2) NOT NULL CHECK (after_score BETWEEN 0 AND 10),
  PRIMARY KEY (appeal_id, action)
);
CREATE UNIQUE INDEX one_appeal_decision ON appeal_events (appeal_id)
  WHERE action IN ('accepted', 'rejected');

CREATE TABLE review_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  verdict_id bigint NOT NULL REFERENCES verdicts (id),
  actor_id bigint NOT NULL REFERENCES users (id),
  decided_at timestamptz NOT NULL,
  previous_decision text,
  decision text NOT NULL CHECK (decision IN ('pass','violation')),
  reason text NOT NULL
);
