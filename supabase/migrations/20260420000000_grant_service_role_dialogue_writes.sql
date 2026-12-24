-- Grant write privileges on bot_dialogue tables to service_role for the protected authoring UI (#239).
-- bot_dialogue_ro remains strictly read-only, and anon/authenticated remain revoked (NFR-01).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA bot_dialogue TO service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA bot_dialogue
      GRANT INSERT, UPDATE, DELETE ON TABLES TO service_role;
  END IF;
END $$;
