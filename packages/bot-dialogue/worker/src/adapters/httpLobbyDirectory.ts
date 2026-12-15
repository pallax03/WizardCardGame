import type { LobbyContext } from "@wizard/bot-dialogue";
import { LobbyStateSchema } from "@wizard/protocol";
import { LRUCache } from "lru-cache";

const FETCH_TIMEOUT_MS = 2_000;
const DEFAULT_TTL_MS = 5 * 60_000;

export type LobbyDirectory = {
  getLobby(lobbyId: string): Promise<LobbyContext | null>;
  invalidate(lobbyId: string): void;
};

/**
 * Reads public lobby metadata from `wizardEngine` via `/api/v1/lobbies/{id}` (Published Language),
 * avoiding any direct access to `wizardEngine` Redis keys or player secrets.
 */
export function createHttpLobbyDirectory(opts: {
  engineBaseUrl: string;
  fetchImpl?: typeof fetch;
  logger?: Pick<Console, "warn">;
  maxEntries?: number;
  ttlMs?: number;
}): LobbyDirectory {
  const baseUrl = opts.engineBaseUrl.replace(/\/+$/, "");
  const fetchImpl = opts.fetchImpl ?? fetch;
  const logger = opts.logger ?? console;
  const cache = new LRUCache<string, LobbyContext>({
    max: opts.maxEntries ?? 500,
    ttl: opts.ttlMs ?? DEFAULT_TTL_MS,
  });

  return {
    invalidate: (lobbyId) => {
      cache.delete(lobbyId);
    },

    async getLobby(lobbyId) {
      const cached = cache.get(lobbyId);
      if (cached) return cached;

      try {
        const res = await fetchImpl(
          `${baseUrl}/api/v1/lobbies/${encodeURIComponent(lobbyId)}`,
          { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
        );
        if (!res.ok) {
          logger.warn(
            `[dialogue-worker] Lobby ${lobbyId} fetch returned HTTP ${res.status}`,
          );
          return null;
        }

        const parsed = LobbyStateSchema.safeParse(await res.json());
        if (!parsed.success) {
          logger.warn(
            `[dialogue-worker] Invalid LobbyState payload for ${lobbyId}`,
          );
          return null;
        }

        const context: LobbyContext = {
          lobbyId: parsed.data.lobbyId,
          players: parsed.data.players,
          maxStrikes: parsed.data.configuration?.maxStrikes,
        };
        cache.set(lobbyId, context);
        return context;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.warn(
          `[dialogue-worker] Failed to fetch lobby ${lobbyId}: ${message}`,
        );
        return null;
      }
    },
  };
}
