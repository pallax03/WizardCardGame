import type { LobbyPlayer } from "@wizard/protocol";

import type { DialogueLine } from "../scenarios/types.ts";

/** Injectable time source (epoch ms) for deterministic tests. */
export type Clock = () => number;
/** Injectable RNG returning `[0, 1)` for deterministic line selection. */
export type Random = () => number;

/** Public lobby snapshot needed by the director without leaking private hands or secrets. */
export type LobbyContext = {
  lobbyId: string;
  players: readonly LobbyPlayer[];
  maxStrikes?: number;
};

export type RoundBudgetState = {
  round: number;
  biddingBanter: number;
  playingBanter: number;
};

export type LobbyMemoryState = {
  lastSpokenAt?: number;
  lastSpeakerBotId?: number;
  conceptLastSpokenAt?: Record<string, number>;
  roundBudget?: RoundBudgetState;
  botTilt?: Record<string, number>;
  botGrudge?: Record<string, Record<string, number>>;
  recentLineIds: readonly string[];
};

/** Read-only port for loading active dialogue lines from the decoupled catalog (`FR-06`). */
export interface DialogueCatalogPort {
  getLines(): Promise<readonly DialogueLine[]>;
}

/** Ephemeral per-lobby memory port (in-memory in tests, Redis `dialogue:*` in worker). */
export interface LobbyMemoryPort {
  get(lobbyId: string): Promise<LobbyMemoryState>;
  save(lobbyId: string, state: LobbyMemoryState): Promise<void>;
  /** Clears match-scoped cooldown while preserving `recentLineIds` for cross-rematch variety. */
  resetForNewMatch(lobbyId: string): Promise<void>;
}
