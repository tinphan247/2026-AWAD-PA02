-- Per-lab seed for the server-side 10% pass review sample (PA#4 criterion 4,
-- FAQ-10). Existing labs receive a random seed; new labs default to a random
-- 31-bit non-negative integer when no explicit seed is passed.
ALTER TABLE labs
  ADD COLUMN sample_seed bigint NOT NULL DEFAULT floor(random() * 2147483647)::bigint;
