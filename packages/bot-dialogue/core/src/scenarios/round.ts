import { isBoldBid } from "../facts/index.ts";
import { type AnyScenarioDef, defineScenario } from "./types.ts";

/**
 * Bidding and end-of-round scenarios ordered most-specific -> most-general (first-match per lane).
 * Disasters precede `round-big-score` so heavy busts beat celebrations without negative guards.
 */
export const ROUND_SCENARIOS: readonly AnyScenarioDef[] = [
  // Rare bold bid by any player (ID kept as human-bold-bid to preserve PR 1 / SQL seeds).
  defineScenario({
    id: "human-bold-bid",
    factType: "BID_PLACED",
    lane: "BANTER",
    voice: "NOT_ACTOR",
    match: (f) => isBoldBid(f.round, f.bid),
  }),
  // Human suffers a painful round loss (<= -20) or is the sole bust while 2+ others hit (R2+).
  defineScenario({
    id: "human-round-disaster",
    factType: "ROUND_ENDED",
    lane: "CLIMAX",
    voice: "NOT_TARGET",
    sharedPool: "shared-mock",
    match: (f, ctx) =>
      ctx.targetIsHuman &&
      (f.worstLoss <= -20 ||
        (f.round >= 2 && f.bustedCount === 1 && f.hitCount >= 2)),
  }),
  // Bot takes the worst round hit (<= -20) from Round 2+ (works in 4p and 6p games alike).
  defineScenario({
    id: "bot-round-scapegoat",
    factType: "ROUND_ENDED",
    lane: "CLIMAX",
    voice: "TARGET",
    sharedPool: "shared-rage",
    match: (f) => f.round >= 2 && f.worstLoss <= -20,
  }),
  // Positive highlight when someone nails a big round score (+40 in R2-4 or +50+ in R5+).
  defineScenario({
    id: "round-big-score",
    factType: "ROUND_ENDED",
    lane: "CLIMAX",
    voice: "NOT_ACTOR",
    match: (f) => (f.round <= 4 && f.topGain >= 40) || f.topGain >= 50,
  }),
];
