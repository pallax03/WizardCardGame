import type { TrickTarget } from "@wizard/bot-dialogue";
import { type Card, cardsEqual, type WizardEvent } from "@wizard/protocol";

import type { AclResult } from "./reduce.ts";
import { EMPTY_TRICK, type MatchState } from "./state.ts";

const isTrumpCard = (card: Card, trumpColor: MatchState["trumpColor"]) =>
  card.type === "Standard" && trumpColor !== null && card.color === trumpColor;

function buildTarget(
  state: MatchState,
  targetId: number,
  card: Card,
): TrickTarget {
  const bid = state.bidsByPlayer[String(targetId)];
  return {
    playerId: targetId,
    card,
    isTrump: isTrumpCard(card, state.trumpColor),
    ...(bid !== undefined ? { bid } : {}),
    tricksWon: state.tricksWonByPlayer[String(targetId)] ?? 0,
  };
}

export function reduceCardPlayed(
  state: MatchState,
  event: Extract<WizardEvent, { action: "CardPlayed" }>,
): AclResult {
  const isWizard = event.fields.card.type === "Wizard";
  const wizardsInTrick = state.trick.wizardsInTrick + (isWizard ? 1 : 0);
  const winningCard = event.fields.winningCard;
  const isWinningCard = Boolean(
    winningCard && cardsEqual(event.fields.card, winningCard),
  );
  const prevWinner = state.trick.winner;
  const didOvertake =
    isWinningCard &&
    prevWinner !== null &&
    prevWinner.playerId !== event.playerId;

  const nextState: MatchState = {
    ...state,
    trick: isWinningCard
      ? {
          winner: { playerId: event.playerId, card: event.fields.card },
          overtaken: didOvertake ? prevWinner : state.trick.overtaken,
          wizardsInTrick,
        }
      : { ...state.trick, wizardsInTrick },
  };

  // Emit instant CARD_PLAYED facts ONLY for Wizards (outcome is final on play).
  if (!isWizard || (!isWinningCard && prevWinner?.card.type !== "Wizard")) {
    return { nextState, action: { kind: "ignore" } };
  }

  const actorId = isWinningCard ? event.playerId : prevWinner!.playerId;
  const target = isWinningCard
    ? didOvertake && prevWinner && prevWinner.playerId !== actorId
      ? buildTarget(state, prevWinner.playerId, prevWinner.card)
      : undefined
    : event.playerId !== actorId
      ? { playerId: event.playerId, card: event.fields.card, isTrump: false }
      : undefined;

  return {
    nextState,
    action: {
      kind: "fact",
      fact: {
        type: "CARD_PLAYED",
        actorId,
        round: state.round ?? 1,
        trickNumber: state.tricksCompletedInRound + 1,
        card: event.fields.card,
        isWinningCard,
        wizardCount: wizardsInTrick,
        ...(target ? { target } : {}),
      },
    },
  };
}

export function reduceTrickWon(
  state: MatchState,
  event: Extract<WizardEvent, { action: "TrickWon" }>,
): AclResult {
  const { winner, overtaken } = state.trick;
  const trickNumber = state.tricksCompletedInRound + 1;
  const clearedState: MatchState = {
    ...state,
    tricksWonByPlayer: {
      ...state.tricksWonByPlayer,
      [String(event.playerId)]: event.fields.tricksWon,
    },
    tricksCompletedInRound: trickNumber,
    trick: { ...EMPTY_TRICK },
  };

  if (!winner || winner.playerId !== event.playerId) {
    return { nextState: clearedState, action: { kind: "ignore" } };
  }

  const target =
    overtaken && overtaken.playerId !== event.playerId
      ? buildTarget(state, overtaken.playerId, overtaken.card)
      : undefined;

  const winnerBid = state.bidsByPlayer[String(event.playerId)];
  return {
    nextState: clearedState,
    action: {
      kind: "fact",
      fact: {
        type: "TRICK_ENDED",
        actorId: event.playerId,
        round: state.round ?? 1,
        trickNumber,
        ...(winnerBid !== undefined ? { winnerBid } : {}),
        winnerTricksWon: event.fields.tricksWon,
        winningCard: winner.card,
        winningCardIsTrump: isTrumpCard(winner.card, state.trumpColor),
        ...(target ? { target } : {}),
      },
    },
  };
}
