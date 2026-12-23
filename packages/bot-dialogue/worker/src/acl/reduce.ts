import type { LobbyContext, ObjectiveFact } from "@wizard/bot-dialogue";
import {
  resolveTrumpColor,
  type SystemEvent,
  type WizardEvent,
} from "@wizard/protocol";

import {
  reduceBidPlaced,
  reduceGameEnded,
  reduceRoundScored,
} from "./scoring.ts";
import { createMatchState, EMPTY_TRICK, type MatchState } from "./state.ts";
import { reduceCardPlayed, reduceTrickWon } from "./trick.ts";

export type AclAction =
  | { kind: "ignore" }
  | { kind: "match_started" }
  | { kind: "lobby_changed" }
  | { kind: "match_ended" }
  | { kind: "fact"; fact: ObjectiveFact };

export type AclResult = {
  /** `null` instructs the worker to delete `match` state after game completion/cancellation. */
  nextState: MatchState | null;
  action: AclAction;
};

const HANDLED_ACTIONS = new Set<string>([
  "GameStarted",
  "GameResumed",
  "GameCancelled",
  "GameEnded",
  "RoundStarted",
  "TrumpColorResolved",
  "BidPlaced",
  "CardPlayed",
  "TrickWon",
  "RoundScored",
]);

const STRIKE_ACTION_RE = /^strikes_(\d+)$/;

export function isHandledEvent(action: string): boolean {
  return HANDLED_ACTIONS.has(action);
}

export function isStrikeSystemAction(action: string): boolean {
  return STRIKE_ACTION_RE.test(action);
}

/** Translates chat/lobby `SystemEvent`s (`afk_replaced`, `strikes_N`) into pure facts. */
export function translateSystemEvent(
  event: SystemEvent,
  lobby: LobbyContext,
): ObjectiveFact | null {
  if (event.action === "afk_replaced") {
    return { type: "AFK_REPLACED", actorId: event.playerId };
  }
  const strikeMatch = STRIKE_ACTION_RE.exec(event.action);
  if (strikeMatch) {
    const strikes =
      Number(strikeMatch[1]) ||
      lobby.players.find((p) => p.id === event.playerId)?.strikes ||
      0;
    if (strikes < 1) return null;
    return {
      type: "STRIKE_RECEIVED",
      actorId: event.playerId,
      strikes,
      ...(lobby.maxStrikes !== undefined
        ? { maxStrikes: lobby.maxStrikes }
        : {}),
    };
  }
  return null;
}

/** Pure stateless Anti-Corruption Layer routing `(state, WizardEvent) -> { nextState, action }`. */
export function reduceWizardEvent(
  state: MatchState,
  event: WizardEvent,
): AclResult {
  switch (event.action) {
    case "GameStarted":
      return {
        nextState: createMatchState(),
        action: { kind: "match_started" },
      };
    case "GameResumed":
      return {
        nextState: state,
        action: { kind: "lobby_changed" },
      };
    case "GameCancelled":
      return { nextState: null, action: { kind: "match_ended" } };
    case "RoundStarted":
      return {
        nextState: {
          ...state,
          round: event.fields.round,
          trumpColor: resolveTrumpColor(event.fields.trump),
          bidsByPlayer: {},
          tricksWonByPlayer: {},
          tricksCompletedInRound: 0,
          trick: { ...EMPTY_TRICK },
        },
        action: { kind: "ignore" },
      };
    case "TrumpColorResolved":
      return {
        nextState: { ...state, trumpColor: event.fields.color },
        action: { kind: "ignore" },
      };
    case "BidPlaced":
      return reduceBidPlaced(state, event);
    case "CardPlayed":
      return reduceCardPlayed(state, event);
    case "TrickWon":
      return reduceTrickWon(state, event);
    case "RoundScored":
      return reduceRoundScored(state, event);
    case "GameEnded":
      return reduceGameEnded(event);
    default:
      return { nextState: state, action: { kind: "ignore" } };
  }
}
