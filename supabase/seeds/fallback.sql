-- Minimal local dev fallback when no synced production dump (`supabase/seeds/*.local.sql`) is present.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM bot_dialogue.rules) THEN
    INSERT INTO bot_dialogue.rules (id, fact_type, where_clause)
    VALUES ('dev-smoke-bid', 'BID_PLACED', '{"self.role": {"$ne": "ACTOR"}}'::jsonb);

    INSERT INTO bot_dialogue.lines (id, rule_id, tone, delivery) VALUES
      ('dev_smoke_friendly', 'dev-smoke-bid', 'Friendly', 'public'),
      ('dev_smoke_toxic', 'dev-smoke-bid', 'Toxic', 'public');

    INSERT INTO bot_dialogue.line_translations (line_id, lang, template) VALUES
      ('dev_smoke_friendly', 'it', '[dev] Bella chiamata {actor}: {bid}!'),
      ('dev_smoke_friendly', 'en', '[dev] Nice bid {actor}: {bid}!'),
      ('dev_smoke_toxic', 'it', '[dev] {bid} prese, {actor}? Coraggioso...'),
      ('dev_smoke_toxic', 'en', '[dev] {bid} tricks, {actor}? Bold move...');
  END IF;
END $$;
