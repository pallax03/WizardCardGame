import { bidPlacedFact } from "@wizard/bot-dialogue";

import type { EventHandlerMap } from "../types.ts";

export const bidPlacedHandlers: EventHandlerMap = {
  BidPlaced(lobbyId, state, event) {
    if (state.round === undefined) {
      return { nextState: state, action: { kind: "ignore" } };
    }

    const bid = event.fields.bid;
    const count = state.bidding.count + 1;
    const total = state.bidding.total + bid;
    const isHighestBidSoFar =
      state.bidding.count > 0 && bid > state.bidding.max;
    const max = Math.max(state.bidding.max, bid);
    const isLastBidder =
      state.playerCount !== undefined && count >= state.playerCount;

    const fact = bidPlacedFact.create({
      lobbyId,
      actorId: event.playerId,
      bid,
      round: state.round,
      totalBidsSoFar: total,
      isLastBidder,
      isHighestBidSoFar,
    });

    return {
      nextState: {
        ...state,
        bidding: { count, total, max },
        bidsByPlayer: { ...state.bidsByPlayer, [String(event.playerId)]: bid },
      },
      action: fact ? { kind: "fact", fact } : { kind: "ignore" },
    };
  },
};
