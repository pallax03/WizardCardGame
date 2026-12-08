import { readFile } from "node:fs/promises";
import {
  type DialogueCatalogPort,
  type DialogueRule,
  DialogueRuleSchema,
} from "@wizard/bot-dialogue";
import { z } from "zod";

const CatalogSchema = z.array(DialogueRuleSchema);
const DEFAULT_RELOAD_INTERVAL_MS = 60_000;

export type LocalFileCatalog = DialogueCatalogPort & {
  reload(): Promise<void>;
};

/**
 * Read-only local JSON catalog adapter refreshed at startup and periodically (`NFR-02`).
 */
export function createLocalFileCatalog(
  opts: {
    filePath?: string;
    reloadIntervalMs?: number;
    clock?: () => number;
    logger?: Pick<Console, "warn">;
  } = {},
): LocalFileCatalog {
  const logger = opts.logger ?? console;
  const reloadIntervalMs = opts.reloadIntervalMs ?? DEFAULT_RELOAD_INTERVAL_MS;
  const clock = opts.clock ?? (() => Date.now());
  let rules: readonly DialogueRule[] = [];
  let lastLoadedAt: number | undefined;

  const reload = async (): Promise<void> => {
    lastLoadedAt = clock();
    if (!opts.filePath) {
      rules = [];
      return;
    }

    try {
      const raw = await readFile(opts.filePath, "utf8");
      const parsed = CatalogSchema.safeParse(JSON.parse(raw));
      if (parsed.success) {
        rules = parsed.data;
      } else {
        logger.warn(
          `[dialogue-catalog] Invalid catalog schema in ${opts.filePath}; keeping previous snapshot.`,
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn(
        `[dialogue-catalog] Failed to load ${opts.filePath} (${message}); keeping previous snapshot.`,
      );
    }
  };

  return {
    reload,
    async getRules() {
      if (
        lastLoadedAt === undefined ||
        clock() - lastLoadedAt >= reloadIntervalMs
      ) {
        await reload();
      }
      return rules;
    },
  };
}
