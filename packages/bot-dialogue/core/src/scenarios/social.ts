import { defineScenario, type ScenarioDef } from "./types.ts";

const SELF_PITY_SCENARIOS = new Set(["bot-robbed", "bot-round-scapegoat"]);
const SELF_RAGE_SCENARIOS = new Set([
  "bot-robbed",
  "bot-round-scapegoat",
  "strike-warning",
]);
const TAUNT_SCENARIOS = new Set([
  "bot-snipes-human",
  "human-bold-bid",
  "human-busted",
  "human-round-disaster",
  "poisoned-zero",
]);

export type SocialChainRule = {
  sources: readonly string[];
  sourceTone?: "Friendly" | "Toxic";
  replyTone?: "Friendly" | "Toxic";
};

/** Single source of truth mapping each 1-hop social scenario to the scenarios and tones that can trigger it. */
export const SOCIAL_CHAIN_RULES: Readonly<Record<string, SocialChainRule>> = {
  "bot-rank-roast": {
    sources: [...TAUNT_SCENARIOS],
  },
  "bot-calm-down": {
    sources: [...SELF_RAGE_SCENARIOS],
    sourceTone: "Toxic",
    replyTone: "Friendly",
  },
  "bot-pile-on": {
    sources: [...SELF_PITY_SCENARIOS],
    replyTone: "Toxic",
  },
};

/**
 * 1-hop Bot <-> Bot social banter triggered by an in-memory `BOT_SPOKE` fact (`depth <= 1`).
 * Ordered most-specific -> most-general (first-match per lane).
 */
export const SOCIAL_SCENARIOS: readonly ScenarioDef<"BOT_SPOKE">[] = [
  // Another bot roasts a trailing/last-place bot that just talked trash using public total scores.
  defineScenario({
    id: "bot-rank-roast",
    factType: "BOT_SPOKE",
    lane: "BANTER",
    voice: "NOT_ACTOR",
    match: (f) =>
      f.actorIsTrailing === true && TAUNT_SCENARIOS.has(f.scenarioId),
  }),
  // Friendly bot calms down a Toxic bot that is raging/complaining (never misfires on taunts!).
  defineScenario({
    id: "bot-calm-down",
    factType: "BOT_SPOKE",
    lane: "BANTER",
    voice: "NOT_ACTOR",
    match: (f) =>
      f.tone === "Toxic" &&
      SELF_RAGE_SCENARIOS.has(f.scenarioId) &&
      (f.tilt >= 2 || f.lane === "CLIMAX"),
  }),
  // Toxic bot piles on a bot that just complained about getting robbed or busting.
  defineScenario({
    id: "bot-pile-on",
    factType: "BOT_SPOKE",
    lane: "BANTER",
    voice: "NOT_ACTOR",
    match: (f) => SELF_PITY_SCENARIOS.has(f.scenarioId),
  }),
];
