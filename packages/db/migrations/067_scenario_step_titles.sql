-- Add an operator-facing title to each scenario step.
-- The title is metadata only and is never included in LINE delivery payloads.
ALTER TABLE scenario_steps ADD COLUMN title TEXT NOT NULL DEFAULT '';
