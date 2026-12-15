ALTER TABLE bot_dialogue.rules
  ALTER COLUMN id SET DEFAULT gen_random_uuid()::text;

ALTER TABLE bot_dialogue.rules
  ADD COLUMN IF NOT EXISTS priority SMALLINT NOT NULL DEFAULT 50
  CHECK (priority BETWEEN 1 AND 100);

ALTER TABLE bot_dialogue.lines
  ALTER COLUMN id SET DEFAULT gen_random_uuid()::text;

ALTER TABLE bot_dialogue.lines
  ADD COLUMN IF NOT EXISTS intensity SMALLINT NOT NULL DEFAULT 1
  CHECK (intensity BETWEEN 1 AND 3);
