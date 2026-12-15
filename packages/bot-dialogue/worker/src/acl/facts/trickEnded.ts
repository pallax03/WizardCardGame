import { type TrickTarget, trickEndedFact } from "@wizard/bot-dialogue";
import { type Card, cardsEqual } from "@wizard/protocol";

import type { MatchState } from "../state.ts";
import type { EventHandlerMap } from "../types.ts";

const isTrumpCard = (card: Card, trumpColor: MatchState["trumpColor"]) =>
  card.type === "Standard" && trumpColor !== null && card.color === trumpColor;

export const trickEndedHandlers: EventHandlerMap = {
  CardPlayed(_lobbyId, state, event) {
    const winningCard = event.fields.winningCard;
    if (!winningCard || !cardsEqual(event.fields.card, winningCard)) {
      return { nextState: state, action: { kind: "ignore" } };
    }

    const overtaken =
      state.trick.winner !== null &&
      state.trick.winner.playerId !== event.playerId
        ? state.trick.winner
        : state.trick.overtaken;

    return {
      nextState: {
        ...state,
        trick: {
          winner: { playerId: event.playerId, card: event.fields.card },
          overtaken,
        },
      },
      action: { kind: "ignore" },
    };
  },

  TrickWon(lobbyId, state, event) {
    const { winner, overtaken } = state.trick;
    const clearedState: MatchState = {
      ...state,
      trick: { winner: null, overtaken: null },
    };

    if (!winner || winner.playerId !== event.playerId) {
      return { nextState: clearedState, action: { kind: "ignore" } };
    }

    const target: TrickTarget | undefined =
      overtaken && overtaken.playerId !== event.playerId
        ? {
            playerId: overtaken.playerId,
            card: overtaken.card,
            isTrump: isTrumpCard(overtaken.card, state.trumpColor),
          }
        : undefined;

    const fact = trickEndedFact.create({
      lobbyId,
      actorId: event.playerId,
      round: state.round ?? 1,
      winnerBid: state.bidsByPlayer[String(event.playerId)],
      winnerTricksWon: event.fields.tricksWon,
      winningCard: winner.card,
      winningCardIsTrump: isTrumpCard(winner.card, state.trumpColor),
      ...(target ? { target } : {}),
    });

    return {
      nextState: clearedState,
      action: fact ? { kind: "fact", fact } : { kind: "ignore" },
    };
  },
};
