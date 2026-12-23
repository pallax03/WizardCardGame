import type { ObjectiveFact, ObjectiveFactType } from "../facts/index.ts";
import type { ScenarioLane } from "../scenarios/types.ts";
import type { LobbyMemoryState, RoundBudgetState } from "./ports.ts";

export const DEFAULT_CONCEPT_COOLDOWN_MS = 25_000;
export const MAX_BIDDING_BANTER = 1;
export const MAX_PLAYING_BANTER = 2;

export type GateCheckInput = {
  factType: ObjectiveFactType;
  lastSpokenAt: number | undefined;
  nowMs: number;
  cooldownMs: number;
};

export function resolveActiveRoundBudget(
  memory: Pick<LobbyMemoryState, "roundBudget">,
  round: number,
): RoundBudgetState {
  return memory.roundBudget?.round === round
    ? memory.roundBudget
    : { round, biddingBanter: 0, playingBanter: 0 };
}

export function isLaneEligible(
  lane: ScenarioLane,
  fact: ObjectiveFact,
  memory: Pick<LobbyMemoryState, "roundBudget">,
): boolean {
  if (lane === "CLIMAX") return true;
  if (fact.type === "BID_PLACED") {
    return (
      resolveActiveRoundBudget(memory, fact.round).biddingBanter <
      MAX_BIDDING_BANTER
    );
  }
  if (fact.type === "CARD_PLAYED" || fact.type === "TRICK_ENDED") {
    return (
      resolveActiveRoundBudget(memory, fact.round).playingBanter <
      MAX_PLAYING_BANTER
    );
  }
  return true;
}

export function isConceptOnCooldown(
  scenarioId: string,
  factType: ObjectiveFactType,
  conceptLastSpokenAt: Readonly<Record<string, number>> | undefined,
  nowMs: number,
  conceptCooldownMs: number,
): boolean {
  if (
    factType !== "BID_PLACED" &&
    factType !== "CARD_PLAYED" &&
    factType !== "TRICK_ENDED"
  ) {
    return false;
  }
  if (conceptCooldownMs <= 0) return false;
  const last = conceptLastSpokenAt?.[scenarioId];
  return last !== undefined && nowMs - last < conceptCooldownMs;
}

/**
 * Global anti-overlap gate:
 * - `GAME_ENDED` and `ROUND_ENDED` always pass regardless of `cooldownMs`.
 * - Other facts enforce `cooldownMs` since `lastSpokenAt`.
 */
export function canSpeakNow(input: GateCheckInput): boolean {
  if (input.factType === "GAME_ENDED" || input.factType === "ROUND_ENDED") {
    return true;
  }
  if (
    input.cooldownMs > 0 &&
    input.lastSpokenAt !== undefined &&
    input.nowMs - input.lastSpokenAt < input.cooldownMs
  ) {
    return false;
  }
  return true;
}
