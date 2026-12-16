import {
  isBuzzerRuinTarget,
  isHighCardSteal,
  isLastTrick,
  isWinnerJustBusted,
  type TrickEndedFact,
} from "../facts/index.ts";
import { defineScenario, type ScenarioDef } from "./types.ts";

function isPoisonedZero(f: TrickEndedFact): boolean {
  return Boolean(
    f.round >= 3 &&
    f.winnerBid === 0 &&
    f.winnerTricksWon === 1 &&
    f.winningCard.type === "Standard" &&
    !f.winningCardIsTrump &&
    f.winningCard.rank <= 8,
  );
}

function isSavedFromBust(f: TrickEndedFact): boolean {
  return Boolean(
    f.round >= 2 &&
    f.target &&
    f.target.bid !== undefined &&
    (f.target.tricksWon ?? 0) === f.target.bid &&
    f.target.card.type === "Standard" &&
    (f.target.card.rank >= 11 || (f.target.isTrump && f.target.card.rank >= 9)),
  );
}

export const TRICK_SCENARIOS: readonly ScenarioDef<"TRICK_ENDED">[] = [
  // Everyone played a Jester in the trick; the lead Jester unexpectedly wins it.
  defineScenario({
    id: "all-jesters",
    factType: "TRICK_ENDED",
    tier: "CLIMAX",
    voice: "NOT_ACTOR",
    match: (f) => f.winningCard.type === "Jester",
  }),
  // Human was 1 trick from making bid and gets robbed on the very last card of the round.
  defineScenario({
    id: "buzzer-ruin-human",
    factType: "TRICK_ENDED",
    tier: "CLIMAX",
    voice: "SPECTATOR",
    match: (f, ctx) =>
      isBuzzerRuinTarget(f.round, isLastTrick(f), f.wonOnLastCard, f.target) &&
      ctx.targetIsHuman,
  }),
  // Bot was 1 trick from making bid and gets robbed by a human on the very last card of the round.
  defineScenario({
    id: "buzzer-ruin-bot",
    factType: "TRICK_ENDED",
    tier: "CLIMAX",
    voice: "TARGET",
    match: (f, ctx) =>
      isBuzzerRuinTarget(f.round, isLastTrick(f), f.wonOnLastCard, f.target) &&
      ctx.actorIsHuman,
  }),
  // Human bid 0 and got trapped into winning with a low off-suit card (<= 8) in Round 3+.
  defineScenario({
    id: "poisoned-zero",
    factType: "TRICK_ENDED",
    tier: "CLIMAX",
    voice: "NOT_ACTOR",
    match: (f, ctx) => isPoisonedZero(f) && ctx.actorIsHuman,
  }),
  // Human steals a high card from the same bot (non-Wizard) for the 2nd+ time (grudge escalation).
  defineScenario({
    id: "bot-nemesis",
    factType: "TRICK_ENDED",
    tier: "CLIMAX",
    voice: "TARGET",
    match: (f, ctx) =>
      f.winningCard.type !== "Wizard" &&
      isHighCardSteal(f) &&
      ctx.actorIsHuman &&
      ctx.grudgeOnActor >= 2,
  }),
  // Bot already met its bid and was about to bust with a high card, until a human overtook it.
  defineScenario({
    id: "bot-saved-from-bust",
    factType: "TRICK_ENDED",
    tier: "CLIMAX",
    voice: "TARGET",
    match: (f, ctx) => isSavedFromBust(f) && ctx.actorIsHuman,
  }),
  // Human already met their bid and was about to bust with a high card, until a bot overtook it.
  defineScenario({
    id: "human-saved-from-bust",
    factType: "TRICK_ENDED",
    tier: "CLIMAX",
    voice: "ACTOR",
    match: (f, ctx) => isSavedFromBust(f) && ctx.targetIsHuman,
  }),
  // Human steals a bot's high card (12/13 or trump >= 10) without a Wizard.
  defineScenario({
    id: "bot-robbed",
    factType: "TRICK_ENDED",
    tier: "NOTABLE",
    voice: "TARGET",
    match: (f, ctx) =>
      f.winningCard.type !== "Wizard" && isHighCardSteal(f) && ctx.actorIsHuman,
  }),
  // Human busts mid-round (non-zero bid) while others still need tricks and nobody else has busted.
  defineScenario({
    id: "human-busted",
    factType: "TRICK_ENDED",
    tier: "BANTER",
    voice: "NOT_ACTOR",
    match: (f, ctx) =>
      f.round >= 3 &&
      isWinnerJustBusted(f) &&
      f.winnerBid !== 0 &&
      !isLastTrick(f) &&
      f.othersStillNeedTricks &&
      f.otherBustedCount === 0 &&
      ctx.actorIsHuman,
  }),
];
