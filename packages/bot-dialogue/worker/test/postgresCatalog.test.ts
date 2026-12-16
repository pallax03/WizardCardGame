import { describe, expect, it, vi } from "vitest";

import {
  createPostgresCatalog,
  type PgQueryClient,
  resolvePoolConfig,
} from "../src/adapters/postgresCatalog.ts";

describe("PostgresCatalogAdapter", () => {
  it("returns empty lines when no db client is configured", async () => {
    const catalog = createPostgresCatalog();
    expect(await catalog.getLines()).toEqual([]);
  });

  it("loads active lines with scenario_ids and caches until reloadIntervalMs", async () => {
    let now = 1_000;
    const query = vi.fn<PgQueryClient["query"]>().mockResolvedValue({
      rows: [
        {
          line_id: "high_bid_friendly_1",
          scenario_id: "ep-kamikaze-bid",
          tone: "Friendly",
          intensity: 1,
          delivery: "public",
        },
        {
          line_id: "shared_snipe_toxic_1",
          scenario_id: "ep-king-sniped-bot",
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

    const first = await catalog.getLines();
    expect(first).toHaveLength(2);
    expect(first[1]?.scenarioId).toBe("ep-king-sniped-bot");
    expect(query).toHaveBeenCalledTimes(1);

    now += 30_000;
    await catalog.getLines();
    expect(query).toHaveBeenCalledTimes(1);

    now += 30_000;
    await catalog.getLines();
    expect(query).toHaveBeenCalledTimes(2);
  });

  it("skips malformed rows while retaining valid lines", async () => {
    const warn = vi.fn();
    const query = vi.fn<PgQueryClient["query"]>().mockResolvedValue({
      rows: [
        {
          line_id: "bad_1",
          scenario_id: "",
          tone: "Friendly",
          intensity: 1,
          delivery: "public",
        },
        {
          line_id: "good_1",
          scenario_id: "ep-game-standard",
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

    const lines = await catalog.getLines();
    expect(lines.map((l) => l.lineId)).toEqual(["good_1"]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("preserves previous valid snapshot when PostgreSQL query fails", async () => {
    const warn = vi.fn();
    const query = vi
      .fn<PgQueryClient["query"]>()
      .mockResolvedValueOnce({
        rows: [
          {
            line_id: "high_bid_1",
            scenario_id: "ep-kamikaze-bid",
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

    expect(await catalog.getLines()).toHaveLength(1);

    await catalog.reload();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(await catalog.getLines()).toHaveLength(1);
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
