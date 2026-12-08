import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createLocalFileCatalog } from "../src/adapters/localFileCatalog.ts";

describe("LocalFileCatalogAdapter", () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      tempDirs.map((dir) => rm(dir, { recursive: true, force: true })),
    );
    tempDirs.length = 0;
  });

  it("returns empty rules when no catalog path is configured", async () => {
    const catalog = createLocalFileCatalog();
    expect(await catalog.getRules()).toEqual([]);
  });

  it("loads valid rules and preserves previous valid snapshot on invalid reload", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "wizard-catalog-"));
    tempDirs.push(dir);
    const filePath = path.join(dir, "catalog.json");

    await writeFile(
      filePath,
      JSON.stringify([
        {
          id: "high-bid",
          factType: "BID_PLACED",
          roleFilter: "OPPONENT",
          where: { bid: { $gte: 3 } },
          lines: [
            { lineId: "high_bid_1", tone: "Friendly", delivery: "public" },
          ],
        },
      ]),
      "utf8",
    );

    const warn = vi.fn();
    const catalog = createLocalFileCatalog({
      filePath,
      logger: { warn },
    });

    expect(await catalog.getRules()).toHaveLength(1);

    await writeFile(filePath, JSON.stringify([{ invalid: true }]), "utf8");
    await catalog.reload();

    expect(warn).toHaveBeenCalledTimes(1);
    expect(await catalog.getRules()).toHaveLength(1);
  });

  it("falls back gracefully when the catalog file is missing", async () => {
    const warn = vi.fn();
    const catalog = createLocalFileCatalog({
      filePath: "/non-existent/catalog.local.json",
      logger: { warn },
    });

    expect(await catalog.getRules()).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
