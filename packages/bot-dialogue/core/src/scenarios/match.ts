import { type AnyScenarioDef, defineScenario } from "./types.ts";

export const MATCH_SCENARIOS: readonly AnyScenarioDef[] = [
  // Match ends with a tight finish (winner leads 2nd place by <= 20 points).
  defineScenario({
    id: "game-close",
    factType: "GAME_ENDED",
    tier: "CLIMAX",
    voice: "NOT_ACTOR",
    match: (f) => f.margin <= 20,
  }),
  // Match ends in a blowout (winner leads 2nd place by >= 80 points).
  defineScenario({
    id: "game-landslide",
    factType: "GAME_ENDED",
    tier: "CLIMAX",
    voice: "SPECTATOR",
    match: (f) => f.margin >= 80,
  }),
  // Bot takes over an AFK human's seat (1st-person entrance).
  defineScenario({
    id: "afk-takeover",
    factType: "AFK_REPLACED",
    tier: "CLIMAX",
    voice: "ACTOR",
    match: () => true,
  }),
  // Standard match-end commentary when neither close nor landslide.
  defineScenario({
    id: "game-standard",
    factType: "GAME_ENDED",
    tier: "NOTABLE",
    voice: "SPECTATOR",
    match: () => true,
  }),
  // Player receives their final timeout strike before AFK replacement.
  defineScenario({
    id: "strike-warning",
    factType: "STRIKE_RECEIVED",
    tier: "CLIMAX",
    voice: "NOT_ACTOR",
    match: (f) => f.isLastWarning,
  }),
];
