import {
  type CardPlayedFact,
  isBuzzerRuinTarget,
  isHighCardTarget,
} from "../facts/index.ts";
import { defineScenario, type ScenarioDef } from "./types.ts";

const isCardBuzzer = (f: CardPlayedFact): boolean =>
  isBuzzerRuinTarget(
    f.round,
    f.trickNumber === f.round,
    f.isLastCard,
    f.target,
  );

export const CARD_SCENARIOS: readonly ScenarioDef<"CARD_PLAYED">[] = [
  // 2+ Wizards collide in the same trick (Rounds 1-4), or 3+ Wizards in the same trick in any round.
  defineScenario({
    id: "wizard-clash",
    factType: "CARD_PLAYED",
    tier: "CLIMAX",
    voice: "NOT_ACTOR",
    match: (f) =>
      !f.isWinningCard &&
      ((f.round <= 4 && f.wizardCount >= 2) || f.wizardCount >= 3),
  }),
  // Same player wins 2 Wizards in Rounds 2-3, or 3+ Wizards in any round, without busting.
  defineScenario({
    id: "wizard-hoarder",
    factType: "CARD_PLAYED",
    tier: "CLIMAX",
    voice: "NOT_ACTOR",
    match: (f) =>
      f.isWinningCard &&
      ((f.round >= 2 && f.round <= 3 && f.actorWizardsWon === 2) ||
        f.actorWizardsWon >= 3) &&
      (f.actorBid === undefined || f.actorTricksWon + 1 <= f.actorBid),
  }),
  // Human drops a Wizard on the last card of a non-final trick just to beat a low off-suit card (<= 5).
  defineScenario({
    id: "wasted-wizard",
    factType: "CARD_PLAYED",
    tier: "CLIMAX",
    voice: "NOT_ACTOR",
    match: (f, ctx) =>
      f.isWinningCard &&
      f.isLastCard &&
      f.round >= 3 &&
      f.trickNumber < f.round &&
      f.target !== undefined &&
      !f.target.isTrump &&
      f.target.card.type === "Standard" &&
      f.target.card.rank <= 5 &&
      ctx.actorIsHuman,
  }),
  // Human steals a high card from the same bot with a Wizard for the 2nd+ time (grudge escalation).
  defineScenario({
    id: "bot-nemesis",
    factType: "CARD_PLAYED",
    tier: "CLIMAX",
    voice: "TARGET",
    match: (f, ctx) =>
      f.isWinningCard &&
      !isCardBuzzer(f) &&
      isHighCardTarget(f.round, f.trickNumber, f.target) &&
      ctx.actorIsHuman &&
      ctx.grudgeOnActor >= 2,
  }),
  // Bot snipes a human's high card (rank >= 11 or trump >= 8) with a Wizard (1st-person brag).
  defineScenario({
    id: "bot-snipes-human",
    factType: "CARD_PLAYED",
    tier: "NOTABLE",
    voice: "ACTOR",
    match: (f, ctx) =>
      f.isWinningCard &&
      !isCardBuzzer(f) &&
      isHighCardTarget(f.round, f.trickNumber, f.target, 11, 8) &&
      ctx.targetIsHuman,
  }),
  // Human snipes a bot's high card (rank >= 12 or trump >= 10) with a Wizard (1st-person complaint).
  defineScenario({
    id: "bot-robbed",
    factType: "CARD_PLAYED",
    tier: "NOTABLE",
    voice: "TARGET",
    match: (f, ctx) =>
      f.isWinningCard &&
      !isCardBuzzer(f) &&
      isHighCardTarget(f.round, f.trickNumber, f.target) &&
      ctx.actorIsHuman,
  }),
];
