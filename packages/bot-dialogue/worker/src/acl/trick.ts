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
  const cardsPlayed = state.trick.cardsPlayed + 1;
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
          cardsPlayed,
          wizardsInTrick,
          overtookAtCard: didOvertake
            ? cardsPlayed
            : state.trick.overtookAtCard,
        }
      : { ...state.trick, cardsPlayed, wizardsInTrick },
  };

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
  const actorBid = state.bidsByPlayer[String(actorId)];

  return {
    nextState,
    action: {
      kind: "fact",
      fact: {
        type: "CARD_PLAYED",
        actorId,
        round: state.round ?? 1,
        trickNumber: state.tricksCompletedInRound + 1,
        isLastCard:
          state.playerCount !== undefined && cardsPlayed >= state.playerCount,
        card: event.fields.card,
        isWinningCard,
        wizardCount: wizardsInTrick,
        actorWizardsWon: (state.wizardsWonByPlayer[String(actorId)] ?? 0) + 1,
        ...(actorBid !== undefined ? { actorBid } : {}),
        actorTricksWon: state.tricksWonByPlayer[String(actorId)] ?? 0,
        ...(target ? { target } : {}),
      },
    },
  };
}

export function reduceTrickWon(
  state: MatchState,
  event: Extract<WizardEvent, { action: "TrickWon" }>,
): AclResult {
  const { winner, overtaken, cardsPlayed, overtookAtCard } = state.trick;
  const trickNumber = state.tricksCompletedInRound + 1;
  const prevWizards = state.wizardsWonByPlayer[String(event.playerId)] ?? 0;
  const wonWithWizard =
    winner !== null &&
    winner.playerId === event.playerId &&
    winner.card.type === "Wizard";
  const clearedState: MatchState = {
    ...state,
    tricksWonByPlayer: {
      ...state.tricksWonByPlayer,
      [String(event.playerId)]: event.fields.tricksWon,
    },
    wizardsWonByPlayer: wonWithWizard
      ? {
          ...state.wizardsWonByPlayer,
          [String(event.playerId)]: prevWizards + 1,
        }
      : state.wizardsWonByPlayer,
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
  const totalCards = event.fields.trickedCards.length || cardsPlayed;
  const wonOnLastCard = totalCards >= 2 && overtookAtCard === totalCards;

  let othersStillNeedTricks = false;
  let otherBustedCount = 0;
  for (const [pid, bid] of Object.entries(state.bidsByPlayer)) {
    if (Number(pid) === event.playerId) continue;
    const won = state.tricksWonByPlayer[pid] ?? 0;
    if (won < bid) othersStillNeedTricks = true;
    if (won > bid) otherBustedCount += 1;
  }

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
        wonOnLastCard,
        ...(winnerBid !== undefined ? { winnerBid } : {}),
        winnerTricksWon: event.fields.tricksWon,
        winningCard: winner.card,
        winningCardIsTrump: isTrumpCard(winner.card, state.trumpColor),
        othersStillNeedTricks,
        otherBustedCount,
        ...(target ? { target } : {}),
      },
    },
  };
}
