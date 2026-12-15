import { describe, expect, it, vi } from "vitest";

import {
  createPostgresCatalog,
  type PgQueryClient,
  resolvePoolConfig,
} from "../src/adapters/postgresCatalog.ts";

describe("PostgresCatalogAdapter", () => {
  it("returns empty rules when no db client is configured", async () => {
    const catalog = createPostgresCatalog();
    expect(await catalog.getRules()).toEqual([]);
  });

  it("groups joined SQL rows into DialogueRule objects and caches until reloadIntervalMs", async () => {
    let now = 1_000;
    const query = vi.fn<PgQueryClient["query"]>().mockResolvedValue({
      rows: [
        {
          rule_id: "high-bid",
          fact_type: "BID_PLACED",
          where_clause: { bid: { $gte: 3 } },
          priority: 65,
          line_id: "high_bid_friendly_1",
          tone: "Friendly",
          intensity: 1,
          delivery: "public",
        },
        {
          rule_id: "high-bid",
          fact_type: "BID_PLACED",
          where_clause: { bid: { $gte: 3 } },
          priority: 65,
          line_id: "high_bid_toxic_1",
          tone: "Toxic",
          intensity: 2,
          delivery: "dm",
        },
      ],
    });

    const catalog = createPostgresCatalog({
      db: { query },
      reloadIntervalMs: 60_000,
      clock: () => now,
    });

    const first = await catalog.getRules();
    expect(first).toHaveLength(1);
    expect(first[0]?.lines).toHaveLength(2);
    expect(query).toHaveBeenCalledTimes(1);

    now += 30_000;
    await catalog.getRules();
    expect(query).toHaveBeenCalledTimes(1);

    now += 30_000;
    await catalog.getRules();
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("skips malformed rows while retaining valid rules", async () => {
    const warn = vi.fn();
    const query = vi.fn<PgQueryClient["query"]>().mockResolvedValue({
      rows: [
        {
          rule_id: "broken-rule",
          fact_type: "UNKNOWN_FACT",
          where_clause: {},
          priority: 50,
          line_id: "bad_1",
          tone: "Friendly",
          intensity: 1,
          delivery: "public",
        },
        {
          rule_id: "valid-rule",
          fact_type: "BID_PLACED",
          where_clause: { bid: { $gte: 2 } },
          priority: 50,
          line_id: "good_1",
          tone: "Toxic",
          intensity: 1,
          delivery: "public",
        },
      ],
    });

    const catalog = createPostgresCatalog({
      db: { query },
      logger: { warn },
    });

    const rules = await catalog.getRules();
    expect(rules.map((r) => r.id)).toEqual(["valid-rule"]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("preserves previous valid snapshot when PostgreSQL query fails", async () => {
    const warn = vi.fn();
    const query = vi
      .fn<PgQueryClient["query"]>()
      .mockResolvedValueOnce({
        rows: [
          {
            rule_id: "high-bid",
            fact_type: "BID_PLACED",
            where_clause: { bid: { $gte: 3 } },
            priority: 50,
            line_id: "high_bid_1",
            tone: "Friendly",
            intensity: 1,
            delivery: "public",
          },
        ],
      })
      .mockRejectedValueOnce(new Error("connection refused"));

    const catalog = createPostgresCatalog({
      db: { query },
      logger: { warn },
    });

    expect(await catalog.getRules()).toHaveLength(1);

    await catalog.reload();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(await catalog.getRules()).toHaveLength(1);
  });
});

describe("resolvePoolConfig", () => {
  it("keeps SSL disabled for localhost and Testcontainers URLs", () => {
    const cfg = resolvePoolConfig(
      "postgresql://bot_dialogue_ro:pwd@127.0.0.1:54322/postgres",
    );
    expect(cfg.ssl).toBeUndefined();
    expect(cfg.max).toBe(2);
  });

  it("enables SSL and strips sslmode for Supabase Supavisor URLs", () => {
    const cfg = resolvePoolConfig(
      "postgresql://bot_dialogue_ro.ref:pwd@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?sslmode=require",
    );
    expect(cfg.ssl).toEqual({ rejectUnauthorized: false });
    expect(cfg.connectionString).not.toContain("sslmode=");
  });
});
