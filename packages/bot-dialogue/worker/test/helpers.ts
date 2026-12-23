import {
  type ActiveTone,
  type Delivery,
  type DialogueLine,
  DialogueLineSchema,
  type LobbyMemoryState,
} from "@wizard/bot-dialogue";

import { createMatchState, type MatchState } from "../src/acl/state.ts";
import type { DialogueStore } from "../src/adapters/redisDialogueStore.ts";

export class InMemoryDialogueStore implements DialogueStore {
  readonly memory = new Map<string, LobbyMemoryState>();
  readonly matches = new Map<string, MatchState>();
  resetCount = 0;

  async get(lobbyId: string) {
    return this.memory.get(lobbyId) ?? { recentLineIds: [] };
  }
  async save(lobbyId: string, state: LobbyMemoryState) {
    this.memory.set(lobbyId, state);
  }
  async resetForNewMatch(lobbyId: string) {
    this.resetCount += 1;
    const current = await this.get(lobbyId);
    this.memory.set(lobbyId, { recentLineIds: current.recentLineIds });
  }
  async getMatch(lobbyId: string) {
    return this.matches.get(lobbyId) ?? createMatchState();
  }
  async saveMatch(lobbyId: string, state: MatchState) {
    this.matches.set(lobbyId, state);
  }
  async clearMatch(lobbyId: string) {
    this.matches.delete(lobbyId);
  }
}

export const line = (
  lineId: string,
  scenarioId: string,
  tone: ActiveTone = "Toxic",
  intensity = 1,
  delivery: Delivery = "public",
): DialogueLine =>
  DialogueLineSchema.parse({ lineId, scenarioId, tone, intensity, delivery });

export const wrapEvent = (event: Record<string, unknown>) =>
  JSON.stringify({ event });

export const flush = () =>
  new Promise<void>((resolve) => setImmediate(resolve));
