-- Purge inactive rules/lines before migrating to the 2-table 1:N scenario_id schema.
DELETE FROM bot_dialogue.lines l
USING bot_dialogue.rules r
WHERE l.rule_id = r.id AND (NOT r.active OR NOT l.active);

DELETE FROM bot_dialogue.lines WHERE NOT active;

ALTER TABLE bot_dialogue.lines
  DROP CONSTRAINT IF EXISTS lines_rule_id_fkey;

ALTER TABLE bot_dialogue.lines
  RENAME COLUMN rule_id TO scenario_id;

DROP INDEX IF EXISTS bot_dialogue.idx_bot_dialogue_lines_rule_id;
CREATE INDEX IF NOT EXISTS idx_bot_dialogue_lines_scenario_id
  ON bot_dialogue.lines (scenario_id);

DROP TABLE IF EXISTS bot_dialogue.rules;
