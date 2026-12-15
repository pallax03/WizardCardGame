import {
  type DialogueCatalogPort,
  type DialogueRule,
  DialogueRuleSchema,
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

type RuleLineRow = {
  rule_id: string;
  fact_type: string;
  where_clause: unknown;
  priority: number;
  line_id: string;
  tone: string;
  intensity: number;
  delivery: string;
};

const LOAD_ACTIVE_RULES_SQL = `
  SELECT
    r.id AS rule_id,
    r.fact_type,
    r.where_clause,
    r.priority,
    l.id AS line_id,
    l.tone,
    l.intensity,
    l.delivery
  FROM bot_dialogue.rules r
  JOIN bot_dialogue.lines l ON l.rule_id = r.id
  WHERE r.active = true AND l.active = true
  ORDER BY r.id, l.id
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

function groupRowsToRules(
  rows: readonly RuleLineRow[],
  logger: Pick<Console, "warn">,
): readonly DialogueRule[] {
  const grouped = new Map<
    string,
    {
      id: string;
      factType: string;
      where: unknown;
      priority: number;
      lines: Array<{
        lineId: string;
        tone: string;
        intensity: number;
        delivery: string;
      }>;
    }
  >();

  for (const row of rows) {
    let entry = grouped.get(row.rule_id);
    if (!entry) {
      entry = {
        id: row.rule_id,
        factType: row.fact_type,
        where: row.where_clause,
        priority: row.priority,
        lines: [],
      };
      grouped.set(row.rule_id, entry);
    }
    entry.lines.push({
      lineId: row.line_id,
      tone: row.tone,
      intensity: row.intensity,
      delivery: row.delivery,
    });
  }

  const validRules: DialogueRule[] = [];
  for (const candidate of grouped.values()) {
    const parsed = DialogueRuleSchema.safeParse(candidate);
    if (parsed.success) {
      validRules.push(parsed.data);
    } else {
      logger.warn(
        `[dialogue-catalog] Skipping invalid rule "${candidate.id}" from DB.`,
      );
    }
  }
  return validRules;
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
  let rules: readonly DialogueRule[] = [];
  let lastLoadedAt: number | undefined;

  const reload = async (): Promise<void> => {
    lastLoadedAt = clock();
    if (!opts.db) {
      rules = [];
      return;
    }

    try {
      const { rows } = await opts.db.query(LOAD_ACTIVE_RULES_SQL);
      rules = groupRowsToRules(rows as RuleLineRow[], logger);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.warn(
        `[dialogue-catalog] Failed to load rules from PostgreSQL (${message}); keeping previous snapshot.`,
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
