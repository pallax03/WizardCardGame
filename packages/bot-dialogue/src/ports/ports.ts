import type { FactParticipant } from "../model/facts.ts";
import type { DialogueRule } from "../model/rules.ts";

/** Injectable time source (epoch ms) for deterministic tests. */
export type Clock = () => number;
/** Injectable RNG returning `[0, 1)` for deterministic line selection. */
export type Random = () => number;

/** Public lobby snapshot needed by the director without leaking private hands or secrets. */
export type LobbyContext = {
  lobbyId: string;
  onlineHumanIds: readonly number[];
  players: readonly FactParticipant[];
};

export type LobbyMemoryState = {
  lastSpokenAt?: number;
  recentLineIds: readonly string[];
};

/** Read-only port for loading dialogue rules (local JSON in MVP, Supabase in #202). */
export interface DialogueCatalogPort {
  getRules(): Promise<readonly DialogueRule[]>;
}

/** Ephemeral per-lobby memory port (in-memory in tests, Redis `dialogue:*` in worker). */
export interface LobbyMemoryPort {
  get(lobbyId: string): Promise<LobbyMemoryState>;
  save(lobbyId: string, state: LobbyMemoryState): Promise<void>;
  /** Clears match-scoped cooldown while preserving `recentLineIds` for cross-rematch variety. */
  resetForNewMatch(lobbyId: string): Promise<void>;
}
