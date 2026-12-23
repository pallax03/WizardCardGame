import {
  type DialogueCatalogPort,
  type DialogueLine,
  DialogueLineSchema,
} from "@wizard/bot-dialogue";
import { Pool, type PoolConfig } from "pg";

const DEFAULT_RELOAD_INTERVAL_MS = 60_000;
const SSL_MODES = new Set(["require", "verify-ca", "verify-full"]);

export type PgQueryClient = {
  query(sql: string): Promise<{ rows: Record<string, unknown>[] }>;
};

export type PostgresCatalog = DialogueCatalogPort & {
  reload(): Promise<void>;
};

type LineRow = {
  line_id: string;
  scenario_id: string;
  tone: string;
  intensity: number;
  delivery: string;
};

const LOAD_ACTIVE_LINES_SQL = `
  SELECT
    id AS line_id,
    scenario_id,
    tone,
    intensity,
    delivery
  FROM bot_dialogue.lines
  WHERE active = true
  ORDER BY id
`;

export function resolvePoolConfig(connectionString: string): PoolConfig {
  const base: PoolConfig = {
    connectionString,
    max: 2,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  };

  try {
    const url = new URL(connectionString);
    const sslMode = url.searchParams.get("sslmode");
    const isSupabaseHost =
      url.hostname.endsWith(".supabase.com") ||
      url.hostname.endsWith(".supabase.co");

    if (isSupabaseHost || (sslMode !== null && SSL_MODES.has(sslMode))) {
      url.searchParams.delete("sslmode");
      return {
        ...base,
        connectionString: url.toString(),
        ssl: { rejectUnauthorized: false },
      };
    }
  } catch {
    // Pass raw connection string through if URL parsing fails.
  }

  return base;
}

export function createPgPool(connectionString: string): Pool {
  return new Pool(resolvePoolConfig(connectionString));
}

function parseLines(
  rows: readonly LineRow[],
  logger: Pick<Console, "warn">,
): readonly DialogueLine[] {
  const validLines: DialogueLine[] = [];
  for (const row of rows) {
    const parsed = DialogueLineSchema.safeParse({
      lineId: row.line_id,
      scenarioId: row.scenario_id,
      tone: row.tone,
      intensity: row.intensity,
      delivery: row.delivery,
    });
    if (parsed.success) {
      validLines.push(parsed.data);
    } else {
      logger.warn(
        `[dialogue-catalog] Skipping invalid line "${String(row.line_id)}" from DB.`,
      );
    }
  }
  return validLines;
}

/**
 * Read-only PostgreSQL catalog adapter refreshed at startup and periodically (`NFR-05`).
 */
export function createPostgresCatalog(
  opts: {
    db?: PgQueryClient;
    reloadIntervalMs?: number;
    clock?: () => number;
    logger?: Pick<Console, "warn">;
  } = {},
): PostgresCatalog {
  const logger = opts.logger ?? console;
  const reloadIntervalMs = opts.reloadIntervalMs ?? DEFAULT_RELOAD_INTERVAL_MS;
  const clock = opts.clock ?? (() => Date.now());
  let lines: readonly DialogueLine[] = [];
  let lastLoadedAt: number | undefined;

  const reload = async (): Promise<void> => {
    lastLoadedAt = clock();
    if (!opts.db) {
      lines = [];
      return;
    }

    try {
      const { rows } = await opts.db.query(LOAD_ACTIVE_LINES_SQL);
      lines = parseLines(rows as LineRow[], logger);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn(
        `[dialogue-catalog] Failed to load lines from PostgreSQL (${message}); keeping previous snapshot.`,
      );
    }
  };

  return {
    reload,
    async getLines() {
      if (
        lastLoadedAt === undefined ||
        clock() - lastLoadedAt >= reloadIntervalMs
      ) {
        await reload();
      }
      return lines;
    },
  };
}
