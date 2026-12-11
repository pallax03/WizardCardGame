import { readFile } from "node:fs/promises";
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

const FIXTURE_SQL = `
  INSERT INTO bot_dialogue.rules (id, fact_type, where_clause) VALUES
    ('rule-bid', 'BID_PLACED', '{"bid": {"$gte": 2}}'::jsonb),
    ('rule-trick', 'TRICK_ENDED', '{"isSteal": true}'::jsonb);

  INSERT INTO bot_dialogue.lines (id, rule_id, tone, delivery) VALUES
    ('line_bid_1', 'rule-bid', 'Friendly', 'public'),
    ('line_bid_2', 'rule-bid', 'Toxic', 'public'),
    ('line_trick_1', 'rule-trick', 'Toxic', 'dm');

  INSERT INTO bot_dialogue.line_translations (line_id, lang, template) VALUES
    ('line_bid_1', 'it', 'it:{actor}:{bid}'),
    ('line_bid_1', 'en', 'en:{actor}:{bid}'),
    ('line_bid_2', 'it', 'it:toxic:{bid}'),
    ('line_bid_2', 'en', 'en:toxic:{bid}'),
    ('line_trick_1', 'it', 'it:dm:{target}'),
    ('line_trick_1', 'en', 'en:dm:{target}');
`;

describe("PostgresCatalog & bot_dialogue_ro (Testcontainers)", () => {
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

    const migrationSql = await readFile(
      path.join(
        repoRoot,
        "supabase/migrations/20260410000000_init_bot_dialogue.sql",
      ),
      "utf8",
    );
    const seedSql = await readFile(
      path.join(repoRoot, "supabase/seed.sql"),
      "utf8",
    );

    await adminPool.query(migrationSql);
    await adminPool.query(seedSql);
    await adminPool.query(FIXTURE_SQL);

    roPool = createPgPool(
      `postgresql://bot_dialogue_ro:bot_dialogue_ro_local@${host}:${port}/postgres`,
    );
  });

  afterAll(async () => {
    await Promise.allSettled([roPool?.end(), adminPool?.end()]);
    await container?.stop();
  });

  it("loads active rules, lines, and it/en translations as bot_dialogue_ro", async () => {
    const catalog = createPostgresCatalog({ db: roPool });
    const rules = await catalog.getRules();

    expect(rules).toHaveLength(2);
    expect(rules.flatMap((r) => r.lines)).toHaveLength(3);

    const { rows } = await roPool.query<{
      line_id: string;
      lang: string;
      template: string;
    }>("SELECT line_id, lang, template FROM bot_dialogue.line_translations");
    expect(rows).toHaveLength(6);
  });

  it("excludes deactivated rules and lines on reload without code changes (FR-06)", async () => {
    const catalog = createPostgresCatalog({ db: roPool });
    expect(await catalog.getRules()).toHaveLength(2);

    await adminPool.query(
      "UPDATE bot_dialogue.rules SET active = false WHERE id = 'rule-trick'",
    );
    await adminPool.query(
      "UPDATE bot_dialogue.lines SET active = false WHERE id = 'line_bid_2'",
    );

    await catalog.reload();
    const updated = await catalog.getRules();

    expect(updated.map((r) => r.id)).toEqual(["rule-bid"]);
    expect(updated[0]?.lines.map((l) => l.lineId)).toEqual(["line_bid_1"]);
  });

  it("denies INSERT, UPDATE, and DELETE for bot_dialogue_ro with 42501 (NFR-01)", async () => {
    const mutations = [
      "INSERT INTO bot_dialogue.rules (id, fact_type) VALUES ('evil', 'BID_PLACED')",
      "UPDATE bot_dialogue.lines SET active = false WHERE id = 'line_bid_1'",
      "DELETE FROM bot_dialogue.line_translations WHERE line_id = 'line_bid_1'",
    ];

    for (const sql of mutations) {
      await expect(roPool.query(sql)).rejects.toMatchObject({ code: "42501" });
    }
  });
});
