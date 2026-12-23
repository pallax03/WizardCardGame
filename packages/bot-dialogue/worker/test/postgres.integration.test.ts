import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import {
  GenericContainer,
  type StartedTestContainer,
  Wait,
} from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createPgPool,
  createPostgresCatalog,
} from "../src/adapters/postgresCatalog.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");

const PRE_SIMPLIFY_FIXTURE_SQL = `
  INSERT INTO bot_dialogue.rules (id, fact_type, where_clause, priority, active) VALUES
    ('ep-kamikaze-bid', 'BID_PLACED', '{}'::jsonb, 74, true),
    ('ep-king-sniped-bot', 'TRICK_ENDED', '{}'::jsonb, 82, true),
    ('stale-rule', 'BID_PLACED', '{}'::jsonb, 10, false);

  INSERT INTO bot_dialogue.lines (id, rule_id, tone, intensity, delivery, active) VALUES
    ('line_bid_1', 'ep-kamikaze-bid', 'Friendly', 1, 'public', true),
    ('line_trick_1', 'ep-king-sniped-bot', 'Toxic', 3, 'dm', true),
    ('line_dead_rule', 'stale-rule', 'Toxic', 1, 'public', true),
    ('line_inactive', 'ep-kamikaze-bid', 'Toxic', 1, 'public', false);

  INSERT INTO bot_dialogue.line_translations (line_id, lang, template) VALUES
    ('line_bid_1', 'it', 'it:{actor}:{bid}'),
    ('line_bid_1', 'en', 'en:{actor}:{bid}'),
    ('line_trick_1', 'it', 'it:dm:{target}'),
    ('line_trick_1', 'en', 'en:dm:{target}'),
    ('line_dead_rule', 'it', 'dead'),
    ('line_inactive', 'it', 'inactive');
`;

describe("PostgresCatalog & 2-table migration (Testcontainers)", () => {
  let container: StartedTestContainer;
  let adminPool: Pool;
  let roPool: Pool;

  beforeAll(async () => {
    container = await new GenericContainer("postgres:16-alpine")
      .withEnvironment({
        POSTGRES_PASSWORD: "postgres",
        POSTGRES_DB: "postgres",
      })
      .withExposedPorts(5432)
      .withWaitStrategy(
        Wait.forLogMessage("database system is ready to accept connections", 2),
      )
      .start();

    const host = container.getHost();
    const port = container.getMappedPort(5432);

    adminPool = new Pool({
      connectionString: `postgresql://postgres:postgres@${host}:${port}/postgres`,
      max: 2,
    });

    const migrationsDir = path.join(repoRoot, "supabase/migrations");
    const migrationFiles = (await readdir(migrationsDir))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    const seedSql = await readFile(
      path.join(repoRoot, "supabase/seed.sql"),
      "utf8",
    );

    // Apply pre-20260416 migrations, seed legacy 3-table rows, then apply 20260416 migration.
    const preSimplify = migrationFiles.filter((f) => !f.startsWith("20260416"));
    const simplify = migrationFiles.filter((f) => f.startsWith("20260416"));

    for (const file of preSimplify) {
      const sql = await readFile(path.join(migrationsDir, file), "utf8");
      await adminPool.query(sql);
    }
    await adminPool.query(seedSql);
    await adminPool.query("TRUNCATE bot_dialogue.rules CASCADE;");
    await adminPool.query(PRE_SIMPLIFY_FIXTURE_SQL);

    for (const file of simplify) {
      const sql = await readFile(path.join(migrationsDir, file), "utf8");
      await adminPool.query(sql);
    }

    roPool = createPgPool(
      `postgresql://bot_dialogue_ro:bot_dialogue_ro_local@${host}:${port}/postgres`,
    );
  });

  afterAll(async () => {
    await Promise.allSettled([roPool?.end(), adminPool?.end()]);
    await container?.stop();
  });

  it("migrates active lines to scenario_ids, purges inactive rows, and drops rules table", async () => {
    const { rows: tableRows } = await adminPool.query<{ exists: boolean }>(
      "SELECT to_regclass('bot_dialogue.rules') IS NOT NULL AS exists",
    );
    expect(tableRows[0]?.exists).toBe(false);

    const catalog = createPostgresCatalog({ db: roPool });
    const lines = await catalog.getLines();
    expect(lines).toEqual([
      {
        lineId: "line_bid_1",
        scenarioId: "ep-kamikaze-bid",
        tone: "Friendly",
        intensity: 1,
        delivery: "public",
      },
      {
        lineId: "line_trick_1",
        scenarioId: "ep-king-sniped-bot",
        tone: "Toxic",
        intensity: 3,
        delivery: "dm",
      },
    ]);

    const { rows: autoRows } = await adminPool.query<{ id: string }>(
      "INSERT INTO bot_dialogue.lines (scenario_id, tone, intensity, delivery) VALUES ('bot-robbed', 'Friendly', 1, 'public') RETURNING id",
    );
    expect(autoRows[0]?.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    await adminPool.query("DELETE FROM bot_dialogue.lines WHERE id = $1", [
      autoRows[0]?.id,
    ]);

    const { rows } = await roPool.query<{ line_id: string }>(
      "SELECT line_id FROM bot_dialogue.line_translations",
    );
    expect(rows).toHaveLength(4);
  });

  it("excludes deactivated lines on reload without code changes (FR-06)", async () => {
    const catalog = createPostgresCatalog({ db: roPool });
    expect(await catalog.getLines()).toHaveLength(2);

    await adminPool.query(
      "UPDATE bot_dialogue.lines SET active = false WHERE id = 'line_trick_1'",
    );

    await catalog.reload();
    const updated = await catalog.getLines();
    expect(updated.map((l) => l.lineId)).toEqual(["line_bid_1"]);
  });

  it("denies INSERT, UPDATE, and DELETE for bot_dialogue_ro with 42501 (NFR-01)", async () => {
    const mutations = [
      "INSERT INTO bot_dialogue.lines (id, scenario_id, tone) VALUES ('evil', 'game-standard', 'Toxic')",
      "UPDATE bot_dialogue.lines SET active = false WHERE id = 'line_bid_1'",
      "DELETE FROM bot_dialogue.line_translations WHERE line_id = 'line_bid_1'",
    ];

    for (const sql of mutations) {
      await expect(roPool.query(sql)).rejects.toMatchObject({ code: "42501" });
    }
  });
});
