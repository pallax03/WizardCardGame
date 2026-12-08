import { resolveTrumpColor } from "@wizard/protocol";

import { createMatchState } from "./state.ts";
import type { EventHandlerMap } from "./types.ts";

export const lifecycleHandlers: EventHandlerMap = {
  GameStarted(lobbyId, _state, event) {
    return {
      nextState: createMatchState(event.fields.playersIds.length),
      action: { kind: "match_started", lobbyId },
    };
  },

  GameResumed(lobbyId, state, event) {
    return {
      nextState: { ...state, playerCount: event.fields.playersIds.length },
      action: { kind: "lobby_changed", lobbyId },
    };
  },

  GameEnded(lobbyId) {
    return { nextState: null, action: { kind: "match_ended", lobbyId } };
  },

  GameCancelled(lobbyId) {
    return { nextState: null, action: { kind: "match_ended", lobbyId } };
  },

  RoundStarted(_lobbyId, state, event) {
    return {
      nextState: {
        ...state,
        round: event.fields.round,
        trumpColor: resolveTrumpColor(event.fields.trump),
        bidding: { count: 0, total: 0, max: -1 },
        trick: { winner: null, overtaken: null },
      },
      action: { kind: "ignore" },
    };
  },

  TrumpColorResolved(_lobbyId, state, event) {
    return {
      nextState: { ...state, trumpColor: event.fields.color },
      action: { kind: "ignore" },
    };
  },
};
