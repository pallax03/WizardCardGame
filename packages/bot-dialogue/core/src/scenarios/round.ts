import { type AnyScenarioDef, defineScenario } from "./types.ts";

export const ROUND_SCENARIOS: readonly AnyScenarioDef[] = [
  // Dumb bot is last bidder on a calm table (<= round) with a forbidden bid, and wildly overbids anyway (self-roast).
  defineScenario({
    id: "dumb-dealer-yolo",
    factType: "BID_PLACED",
    tier: "NOTABLE",
    voice: "ACTOR",
    match: (f, ctx) =>
      ctx.difficulty === "Dumb" &&
      f.isLastBidder &&
      f.round >= 3 &&
      f.forbiddenBid !== undefined &&
      f.bidsBefore <= f.round &&
      f.bid >= 2 &&
      f.totalBidsSoFar - f.round >= 2,
  }),
  // Human places an ambitious high bid (>= 3 and >= 60% of round as highest bid, or >= 80% in Round 5+).
  defineScenario({
    id: "human-bold-bid",
    factType: "BID_PLACED",
    tier: "BANTER",
    voice: "NOT_ACTOR",
    match: (f, ctx) =>
      ctx.actorIsHuman &&
      ((f.round >= 5 && f.bid / f.round >= 0.8) ||
        (f.round >= 3 &&
          f.isHighestBidSoFar &&
          f.bid >= 3 &&
          f.bid / f.round >= 0.6)),
  }),
  // Table collectively overbid (already > round before dealer, ending at +2+); only a low-bidding bot comments.
  defineScenario({
    id: "table-overbid",
    factType: "BID_PLACED",
    tier: "BANTER",
    voice: "ANY",
    match: (f, ctx) =>
      f.isLastBidder &&
      f.round >= 3 &&
      f.bidsBefore > f.round &&
      f.totalBidsSoFar - f.round >= 2 &&
      (f.bidsByPlayer[String(ctx.botId)] ?? 0) <=
        Math.max(1, Math.floor(f.round / 3)),
  }),
  // Every single player busted at the end of Round 3+.
  defineScenario({
    id: "all-busted",
    factType: "ROUND_ENDED",
    tier: "CLIMAX",
    voice: "ANY",
    match: (f) => f.allBusted && f.round >= 3,
  }),
  // Human is the sole bust in Round 3+ (with 2+ hitters) or takes a heavy -40+ hit.
  defineScenario({
    id: "human-round-disaster",
    factType: "ROUND_ENDED",
    tier: "NOTABLE",
    voice: "NOT_TARGET",
    match: (f, ctx) =>
      ctx.targetIsHuman &&
      (f.worstLoss <= -40 ||
        (f.round >= 3 && f.bustedCount === 1 && f.hitCount >= 2)),
  }),
  // Bot is the sole player who busted (-20 or worse) while 2+ others made their bids in Round 3+.
  defineScenario({
    id: "bot-round-scapegoat",
    factType: "ROUND_ENDED",
    tier: "NOTABLE",
    voice: "TARGET",
    match: (f) =>
      f.round >= 3 &&
      f.bustedCount === 1 &&
      f.hitCount >= 2 &&
      f.worstLoss <= -20,
  }),
  // Human scores a huge round (+40+ and >= 70% of max round tricks) while holding the overall lead.
  defineScenario({
    id: "human-big-round",
    factType: "ROUND_ENDED",
    tier: "BANTER",
    voice: "NOT_ACTOR",
    match: (f, ctx) =>
      f.round >= 2 &&
      ctx.actorIsHuman &&
      f.actorId === f.leaderId &&
      f.topGain >= 40 &&
      (f.topGain - 20) / (10 * f.round) >= 0.7,
  }),
];
