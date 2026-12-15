import { trumpRevealedFact } from "@wizard/bot-dialogue";
import { resolveTrumpColor } from "@wizard/protocol";

import type { EventHandlerMap } from "../types.ts";

export const trumpRevealedHandlers: EventHandlerMap = {
  RoundStarted(lobbyId, state, event) {
    const nextState = {
      ...state,
      round: event.fields.round,
      trumpColor: resolveTrumpColor(event.fields.trump),
      bidding: { count: 0, total: 0, max: -1 },
      bidsByPlayer: {},
      trick: { winner: null, overtaken: null },
    };

    if (event.fields.trump.type !== "Jester") {
      return { nextState, action: { kind: "ignore" } };
    }

    const fact = trumpRevealedFact.create({
      lobbyId,
      round: event.fields.round,
      kind: "NO_TRUMP",
    });

    return {
      nextState,
      action: fact ? { kind: "fact", fact } : { kind: "ignore" },
    };
  },

  TrumpColorResolved(lobbyId, state, event) {
    const nextState = { ...state, trumpColor: event.fields.color };
    if (state.round === undefined) {
      return { nextState, action: { kind: "ignore" } };
    }

    const fact = trumpRevealedFact.create({
      lobbyId,
      round: state.round,
      kind: "WIZARD_CHOSEN",
      actorId: event.playerId,
      color: event.fields.color,
    });

    return {
      nextState,
      action: fact ? { kind: "fact", fact } : { kind: "ignore" },
    };
  },
};
