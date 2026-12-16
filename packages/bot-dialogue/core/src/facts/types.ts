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
  bidsBefore: number;
  totalBidsSoFar: number;
  forbiddenBid?: number;
  isLastBidder: boolean;
  isHighestBidSoFar: boolean;
  bidsByPlayer: Readonly<Record<string, number>>;
};

export type CardPlayedFact = {
  type: "CARD_PLAYED";
  actorId: number;
  round: number;
  trickNumber: number;
  isLastCard: boolean;
  card: Card;
  isWinningCard: boolean;
  wizardCount: number;
  actorWizardsWon: number;
  actorBid?: number;
  actorTricksWon: number;
  target?: TrickTarget;
};

export type TrickEndedFact = {
  type: "TRICK_ENDED";
  actorId: number;
  round: number;
  trickNumber?: number;
  wonOnLastCard: boolean;
  winnerBid?: number;
  winnerTricksWon: number;
  winningCard: Card;
  winningCardIsTrump: boolean;
  othersStillNeedTricks: boolean;
  otherBustedCount: number;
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
  allBusted: boolean;
  leaderId: number;
  leaderScore: number;
};

export type GameEndedFact = {
  type: "GAME_ENDED";
  actorId: number;
  targetId?: number;
  winnerScore: number;
  lastScore: number;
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
  isLastWarning: boolean;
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
