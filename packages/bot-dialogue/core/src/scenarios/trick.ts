import {
  isContractKillingSteal,
  isHighCardTarget,
  isSavedFromBust,
  isWinnerJustBusted,
  isWizardSelfBust,
  type TrickEndedFact,
} from "../facts/index.ts";
import { defineScenario, type ScenarioDef } from "./types.ts";

/**
 * `TRICK_ENDED` scenarios ordered most-specific -> most-general (first-match per lane).
 * No negative cross-scenario guards are needed: `poisoned-zero` (`CLIMAX`) precedes `human-busted`.
 */
export const TRICK_SCENARIOS: readonly ScenarioDef<"TRICK_ENDED">[] = [
  // Human was at exact bid and about to bust with a high card until a bot overtook it.
  defineScenario({
    id: "human-saved-from-bust",
    factType: "TRICK_ENDED",
    lane: "CLIMAX",
    voice: "ACTOR",
    match: (f, ctx) => isSavedFromBust(f) && ctx.targetIsHuman,
  }),
  // Any player bid 0 and got trapped into winning with a low off-suit card (<= 8) in Round 3+.
  defineScenario({
    id: "poisoned-zero",
    factType: "TRICK_ENDED",
    lane: "CLIMAX",
    voice: "NOT_ACTOR",
    sharedPool: "shared-mock",
    match: (f) =>
      f.round >= 3 &&
      f.winnerBid === 0 &&
      f.winnerTricksWon === 1 &&
      f.winningCard.type === "Standard" &&
      !f.winningCardIsTrump &&
      f.winningCard.rank <= 8,
  }),
  // Non-Wizard twin of `bot-robbed` (promoted to CLIMAX when it mathematically kills the bid).
  defineScenario({
    id: "bot-robbed",
    factType: "TRICK_ENDED",
    lane: (f) =>
      isContractKillingSteal(f.round, f.trickNumber, f.target)
        ? "CLIMAX"
        : "BANTER",
    voice: "TARGET",
    sharedPool: "shared-rage",
    match: (f, ctx) =>
      f.winningCard.type !== "Wizard" &&
      ctx.actorIsHuman &&
      isHighCardTarget(f.round, f.trickNumber, f.target),
  }),
  // Human mid-round self-bust (R3+) OR any player absurdly self-busting with a Wizard (any round).
  defineScenario({
    id: "human-busted",
    factType: "TRICK_ENDED",
    lane: (f: TrickEndedFact) => (isWizardSelfBust(f) ? "CLIMAX" : "BANTER"),
    voice: "NOT_ACTOR",
    sharedPool: "shared-mock",
    match: (f, ctx) =>
      isWizardSelfBust(f) ||
      (ctx.actorIsHuman && f.round >= 3 && isWinnerJustBusted(f)),
  }),
];
