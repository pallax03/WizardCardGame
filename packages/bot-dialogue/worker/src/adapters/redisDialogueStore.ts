import type { LobbyMemoryPort, LobbyMemoryState } from "@wizard/bot-dialogue";
import type { Redis } from "ioredis";
import { z } from "zod";

import {
  createMatchState,
  type MatchState,
  MatchStateSchema,
} from "../acl/state.ts";

export const DIALOGUE_TTL_SECONDS = 86_400;

export function dialogueKey(lobbyId: string): string {
  return `dialogue:${lobbyId}`;
}

const LobbyMemoryStateSchema = z.object({
  lastSpokenAt: z.number().optional(),
  lastSpokenByBot: z.record(z.string(), z.number()).optional(),
  botTilt: z.record(z.string(), z.number()).optional(),
  botGrudge: z.record(z.string(), z.record(z.string(), z.number())).optional(),
  recentLineIds: z.array(z.string()),
});

export type DialogueStore = LobbyMemoryPort & {
  getMatch(lobbyId: string): Promise<MatchState>;
  saveMatch(lobbyId: string, state: MatchState): Promise<void>;
  clearMatch(lobbyId: string): Promise<void>;
};

/**
 * Ephemeral Redis Hash store isolated under `dialogue:<lobbyId>` (24h TTL),
 * holding both `memory` (cooldown + `recentLineIds`) and `match` (ACL round/trick state).
 */
export function createRedisDialogueStore(
  redis: Pick<Redis, "hget" | "hset" | "hdel" | "expire">,
  ttlSeconds: number = DIALOGUE_TTL_SECONDS,
): DialogueStore {
  const get = async (lobbyId: string): Promise<LobbyMemoryState> => {
    const raw = await redis.hget(dialogueKey(lobbyId), "memory");
    if (!raw) return { recentLineIds: [] };
    try {
      const parsed = LobbyMemoryStateSchema.safeParse(JSON.parse(raw));
      return parsed.success ? parsed.data : { recentLineIds: [] };
    } catch {
      return { recentLineIds: [] };
    }
  };

  const save = async (
    lobbyId: string,
    state: LobbyMemoryState,
  ): Promise<void> => {
    const key = dialogueKey(lobbyId);
    const payload: LobbyMemoryState = {
      ...(state.lastSpokenAt !== undefined
        ? { lastSpokenAt: state.lastSpokenAt }
        : {}),
      ...(state.lastSpokenByBot !== undefined
        ? { lastSpokenByBot: state.lastSpokenByBot }
        : {}),
      ...(state.botTilt !== undefined ? { botTilt: state.botTilt } : {}),
      ...(state.botGrudge !== undefined ? { botGrudge: state.botGrudge } : {}),
      recentLineIds: [...state.recentLineIds],
    };
    await redis.hset(key, "memory", JSON.stringify(payload));
    await redis.expire(key, ttlSeconds);
  };

  return {
    get,
    save,
    async resetForNewMatch(lobbyId) {
      const current = await get(lobbyId);
      await save(lobbyId, { recentLineIds: current.recentLineIds });
    },
    async getMatch(lobbyId) {
      const raw = await redis.hget(dialogueKey(lobbyId), "match");
      if (!raw) return createMatchState();
      try {
        const parsed = MatchStateSchema.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : createMatchState();
      } catch {
        return createMatchState();
      }
    },
    async saveMatch(lobbyId, state) {
      const key = dialogueKey(lobbyId);
      await redis.hset(key, "match", JSON.stringify(state));
      await redis.expire(key, ttlSeconds);
    },
    async clearMatch(lobbyId) {
      await redis.hdel(dialogueKey(lobbyId), "match");
    },
  };
}
