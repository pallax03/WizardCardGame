import { isContractKillingSteal, isHighCardTarget } from "../facts/index.ts";
import { defineScenario, type ScenarioDef } from "./types.ts";

/**
 * Instant reactions on `CARD_PLAYED`: Wizards ONLY, because a Wizard's outcome is final
 * the moment it hits the table. Ordered most-specific -> most-general (first-match per lane).
 */
export const CARD_SCENARIOS: readonly ScenarioDef<"CARD_PLAYED">[] = [
  // Two or more Wizards dropped in the same early trick (R1-4) or 3+ in any trick.
  defineScenario({
    id: "wizard-clash",
    factType: "CARD_PLAYED",
    lane: "CLIMAX",
    voice: "NOT_ACTOR",
    match: (f) => f.wizardCount >= 2 && (f.round <= 4 || f.wizardCount >= 3),
  }),
  // Bot snipes a human's live high card (>= 11 or trump >= 8) with a Wizard.
  defineScenario({
    id: "bot-snipes-human",
    factType: "CARD_PLAYED",
    lane: "BANTER",
    voice: "ACTOR",
    match: (f, ctx) =>
      f.isWinningCard &&
      ctx.targetIsHuman &&
      isHighCardTarget(f.round, f.trickNumber, f.target),
  }),
  // Human snipes a bot's live high card with a Wizard (promoted to CLIMAX when it kills the bid).
  defineScenario({
    id: "bot-robbed",
    factType: "CARD_PLAYED",
    lane: (f) =>
      isContractKillingSteal(f.round, f.trickNumber, f.target)
        ? "CLIMAX"
        : "BANTER",
    voice: "TARGET",
    sharedPool: "shared-rage",
    match: (f, ctx) =>
      f.isWinningCard &&
      ctx.actorIsHuman &&
      isHighCardTarget(f.round, f.trickNumber, f.target),
  }),
];
