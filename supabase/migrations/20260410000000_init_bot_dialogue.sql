CREATE SCHEMA IF NOT EXISTS bot_dialogue;

CREATE TABLE IF NOT EXISTS bot_dialogue.rules (
  id TEXT PRIMARY KEY,
  fact_type TEXT NOT NULL,
  where_clause JSONB NOT NULL DEFAULT '{}'::jsonb,
  active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bot_dialogue.lines (
  id TEXT PRIMARY KEY,
  rule_id TEXT NOT NULL REFERENCES bot_dialogue.rules(id) ON DELETE CASCADE,
  tone TEXT NOT NULL CHECK (tone IN ('Friendly', 'Toxic')),
  delivery TEXT NOT NULL DEFAULT 'public' CHECK (delivery IN ('public', 'dm')),
  active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bot_dialogue.line_translations (
  line_id TEXT NOT NULL REFERENCES bot_dialogue.lines(id) ON DELETE CASCADE,
  lang TEXT NOT NULL CHECK (lang ~ '^[a-z]{2}$'),
  template TEXT NOT NULL,
  PRIMARY KEY (line_id, lang)
);

CREATE INDEX IF NOT EXISTS idx_bot_dialogue_lines_rule_id
  ON bot_dialogue.lines(rule_id);

-- Close bot_dialogue to PostgREST / anon / browser clients (NFR-01).
REVOKE ALL ON SCHEMA bot_dialogue FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON SCHEMA bot_dialogue FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON SCHEMA bot_dialogue FROM authenticated;
  END IF;
END $$;

-- Least-privilege read-only role; password is set per environment outside migrations.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'bot_dialogue_ro') THEN
    CREATE ROLE bot_dialogue_ro NOLOGIN;
  END IF;
END $$;

DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO bot_dialogue_ro', current_database());
END $$;

GRANT USAGE ON SCHEMA bot_dialogue TO bot_dialogue_ro;
GRANT SELECT ON ALL TABLES IN SCHEMA bot_dialogue TO bot_dialogue_ro;
ALTER DEFAULT PRIVILEGES IN SCHEMA bot_dialogue GRANT SELECT ON TABLES TO bot_dialogue_ro;

-- Allow server-side PostgREST reads via service_role (read-only until #239).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT USAGE ON SCHEMA bot_dialogue TO service_role;
    GRANT SELECT ON ALL TABLES IN SCHEMA bot_dialogue TO service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA bot_dialogue GRANT SELECT ON TABLES TO service_role;
  END IF;
END $$;
