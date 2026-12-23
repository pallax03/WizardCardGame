import type { BotPerspectiveRole, ObjectiveFact } from "../facts/index.ts";
import { CARD_SCENARIOS } from "./card.ts";
import { MATCH_SCENARIOS } from "./match.ts";
import { ROUND_SCENARIOS } from "./round.ts";
import { SOCIAL_SCENARIOS } from "./social.ts";
import { TRICK_SCENARIOS } from "./trick.ts";
import type { AnyScenarioDef, ScenarioContext, SpeakerVoice } from "./types.ts";

export * from "./card.ts";
export * from "./match.ts";
export * from "./round.ts";
export * from "./social.ts";
export * from "./trick.ts";
export * from "./types.ts";

export const SCENARIOS: readonly AnyScenarioDef[] = [
  ...CARD_SCENARIOS,
  ...TRICK_SCENARIOS,
  ...ROUND_SCENARIOS,
  ...MATCH_SCENARIOS,
  ...SOCIAL_SCENARIOS,
];

export function matchesVoice(
  voice: SpeakerVoice,
  role: BotPerspectiveRole,
): boolean {
  switch (voice) {
    case "ACTOR":
      return role === "ACTOR";
    case "TARGET":
      return role === "TARGET";
    case "NOT_ACTOR":
      return role !== "ACTOR";
    case "NOT_TARGET":
      return role !== "TARGET";
    case "SPECTATOR":
      return role === "SPECTATOR";
  }
}

/** Type-narrowed predicate evaluation for any `AnyScenarioDef` against an `ObjectiveFact`. */
export function matchesScenario(
  scenario: AnyScenarioDef,
  fact: ObjectiveFact,
  ctx: ScenarioContext,
): boolean {
  if (scenario.factType !== fact.type) return false;
  if (!matchesVoice(scenario.voice, ctx.role)) return false;
  return scenario.match(fact as never, ctx);
}
