import type { Card } from "@wizard/protocol";

export type TrickTarget = {
  playerId: number;
  card: Card;
  isTrump: boolean;
  bid?: number;
  tricksWon?: number;
};

export type BidPlacedFact = {
  type: "BID_PLACED";
  actorId: number;
  bid: number;
  round: number;
};

export type CardPlayedFact = {
  type: "CARD_PLAYED";
  actorId: number;
  round: number;
  trickNumber: number;
  card: Card;
  isWinningCard: boolean;
  wizardCount: number;
  target?: TrickTarget;
};

export type TrickEndedFact = {
  type: "TRICK_ENDED";
  actorId: number;
  round: number;
  trickNumber?: number;
  winnerBid?: number;
  winnerTricksWon: number;
  winningCard: Card;
  winningCardIsTrump: boolean;
  target?: TrickTarget;
};

export type RoundEndedFact = {
  type: "ROUND_ENDED";
  round: number;
  actorId: number;
  targetId?: number;
  topGain: number;
  worstLoss: number;
  bustedCount: number;
  hitCount: number;
};

export type GameEndedFact = {
  type: "GAME_ENDED";
  actorId: number;
  targetId?: number;
  winnerScore: number;
  margin: number;
};

export type AfkReplacedFact = {
  type: "AFK_REPLACED";
  actorId: number;
};

export type StrikeReceivedFact = {
  type: "STRIKE_RECEIVED";
  actorId: number;
  strikes: number;
  maxStrikes?: number;
};

export type ObjectiveFact =
  | BidPlacedFact
  | CardPlayedFact
  | TrickEndedFact
  | RoundEndedFact
  | GameEndedFact
  | AfkReplacedFact
  | StrikeReceivedFact;

export type ObjectiveFactType = ObjectiveFact["type"];
export type BotPerspectiveRole = "ACTOR" | "TARGET" | "SPECTATOR";

/** Returns the target player ID for facts that involve a victim/target, if any. */
export function getFactTargetId(fact: ObjectiveFact): number | undefined {
  switch (fact.type) {
    case "CARD_PLAYED":
    case "TRICK_ENDED":
      return fact.target?.playerId;
    case "ROUND_ENDED":
    case "GAME_ENDED":
      return fact.targetId;
    default:
      return undefined;
  }
}

/** Resolves the speaker bot's perspective relative to `fact`. */
export function resolveBotRole(
  fact: ObjectiveFact,
  botId: number,
): BotPerspectiveRole {
  if (fact.actorId === botId) return "ACTOR";
  if (getFactTargetId(fact) === botId) return "TARGET";
  return "SPECTATOR";
}
