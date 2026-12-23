-- Minimal local dev fallback when no synced production dump (`supabase/seeds/*.local.sql`) is present.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM bot_dialogue.lines) THEN
    INSERT INTO bot_dialogue.lines (id, scenario_id, tone, delivery) VALUES
      ('dev_smoke_friendly', 'game-standard', 'Friendly', 'public'),
      ('dev_smoke_toxic', 'game-standard', 'Toxic', 'public');

    INSERT INTO bot_dialogue.line_translations (line_id, lang, template) VALUES
      ('dev_smoke_friendly', 'it', '[dev] Bella partita! Vince {actor} a {winner_score}.'),
      ('dev_smoke_friendly', 'en', '[dev] Great game! {actor} wins with {winner_score}.'),
      ('dev_smoke_toxic', 'it', '[dev] Vince {actor} a {winner_score}, che sculata!'),
      ('dev_smoke_toxic', 'en', '[dev] {actor} wins at {winner_score}, pure luck!');
  END IF;
END $$;
