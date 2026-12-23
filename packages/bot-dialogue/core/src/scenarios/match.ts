import { type AnyScenarioDef, defineScenario } from "./types.ts";

/**
 * Match-end and AFK/strike scenarios ordered most-specific -> most-general (first-match per lane).
 * `game-close` precedes `game-standard`, so `game-standard` needs no negative margin guard.
 */
export const MATCH_SCENARIOS: readonly AnyScenarioDef[] = [
  // Match ends with a tight finish (winner leads 2nd place by <= 20 points).
  defineScenario({
    id: "game-close",
    factType: "GAME_ENDED",
    lane: "CLIMAX",
    voice: "NOT_ACTOR",
    match: (f) => f.margin <= 20,
  }),
  // Standard match-end commentary (fallback after `game-close`).
  defineScenario({
    id: "game-standard",
    factType: "GAME_ENDED",
    lane: "CLIMAX",
    voice: "SPECTATOR",
    match: () => true,
  }),
  // Player receives a timeout strike (escalates intensity 1 -> 2 before AFK takeover).
  defineScenario({
    id: "strike-warning",
    factType: "STRIKE_RECEIVED",
    lane: "CLIMAX",
    voice: "NOT_ACTOR",
    match: (f) => f.strikes >= 1,
  }),
  // Bot takes over an AFK human's seat (1st-person entrance).
  defineScenario({
    id: "afk-takeover",
    factType: "AFK_REPLACED",
    lane: "CLIMAX",
    voice: "ACTOR",
    match: () => true,
  }),
];
