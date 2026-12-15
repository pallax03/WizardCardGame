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

  GameCancelled(lobbyId) {
    return { nextState: null, action: { kind: "match_ended", lobbyId } };
  },
};
