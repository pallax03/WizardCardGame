import type {
  Card,
  CardColor,
  EventMessage,
  GameBoardState,
  PlayedCardEntry,
  Scoreboard,
  Trump,
} from "../types";

/**
 * Checks whether two cards are identical in type, color, and rank/id.
 */
export function cardEquals(
  a: Card | null | undefined,
  b: Card | null | undefined,
): boolean {
  if (!a || !b) return a === b;
  if (a.type !== b.type) return false;
  if (a.type === "Standard" && b.type === "Standard") {
    return a.color === b.color && a.rank === b.rank;
  }
  if (a.type === "Wizard" && b.type === "Wizard") {
    return a.id === b.id;
  }
  if (a.type === "Jester" && b.type === "Jester") {
    return a.id === b.id;
  }
  return false;
}

/**
 * Formats a card into a human-readable string (e.g. "Red 7", "Wizard #1", "Jester #2").
 */
export function cardToString(card: Card): string {
  if (card.type === "Standard") {
    return `${card.color} ${card.rank}`;
  }
  if (card.type === "Wizard") {
    return `Wizard #${card.id}`;
  }
  if (card.type === "Jester") {
    return `Jester #${card.id}`;
  }
  return "Unknown Card";
}

/**
 * Checks if a given card is present in a list of cards (e.g. legal cards).
 */
export function isCardInList(target: Card, list: Card[]): boolean {
  return list.some((c) => cardEquals(c, target));
}

/**
 * Extracts the effective trump color from a Trump object, if resolved.
 */
export function getTrumpColor(trump: Trump | null): CardColor | null {
  if (!trump) return null;
  if (trump.type === "Standard" || trump.type === "WizardResolved") {
    return trump.color;
  }
  return null;
}

export const initialGameBoardState: GameBoardState = {
  status: "WAITING",
  round: 1,
  trump: null,
  effectiveTrumpColor: null,
  hand: [],
  legalCards: [],
  table: [],
  winningCard: null,
  followingColor: null,
  bids: {},
  tricksWon: {},
  scoreboard: null,
  currentTurn: {
    actionType: "NONE",
    playerId: null,
    isMyTurn: false,
  },
  lastTrick: null,
  lastError: null,
  invalidBid: null,
  eventsHistory: [],
};

export function formatInvalidBidError(round: number, bid: number): string {
  return (
    `Puntata non valida: ${bid} non ammessa al Round ${round} - ` +
    `la somma delle puntate non può essere uguale al numero di carte (${round}).`
  );
}

function parseInvalidBidField(value: unknown): number | null {
  const amount = Number(value);
  if (value === null || value === undefined) return null;
  if (!Number.isInteger(amount)) return null;
  return amount;
}

export function parseInvalidBid(
  code: string,
): { round: number; bid: number } | null {
  const match = /InvalidBid\(\s*(\d+)\s*,\s*(-?\d+)\s*\)/.exec(code);
  if (!match) return null;
  return { round: Number(match[1]), bid: Number(match[2]) };
}

export function formatGameActionError(
  code: string,
  round: number,
  bidHint?: number,
): string {
  // GameActionRejected avvolge il GameError: estrai il contenuto interno.
  const rejectedMatch = /GameActionRejected\((.*)\)\s*$/.exec(code);
  const inner = rejectedMatch ? rejectedMatch[1] : code;

  if (inner.includes("GamePaused")) {
    return (
      "Partita in pausa: un giocatore è offline o la partita è stata messa in pausa. " +
      errorsI18n.wait_reconnect
    );
  }
  if (inner.includes("InvalidBid")) {
    const parsed = parseInvalidBid(inner);
    const parsedRound = parsed ? parsed.round : round;
    const parsedBid = parsed ? parsed.bid : bidHint;
    if (parsedBid !== undefined && !Number.isNaN(parsedBid)) {
      return formatInvalidBidError(parsedRound, parsedBid);
    }
    return (
      `Puntata non valida al Round ${parsedRound} - ` +
      `la somma delle puntate non può essere uguale al numero di carte (${parsedRound}).`
    );
  }
  if (inner.includes("CardNotAllowed") || inner.includes("MustFollowColor")) {
    return errorsI18n.card_not_allowed_suit;
  }
  if (inner.includes("CardNotInHand")) {
    return errorsI18n.card_not_in_hand;
  }
  if (inner.includes("NotYourTurn")) {
    return errorsI18n.not_your_turn;
  }
  if (inner.includes("InvalidAction")) {
    return errorsI18n.invalid_action;
  }
  if (inner.includes("PlayersOffline")) {
    return errorsI18n.start_offline;
  }
  if (inner.includes("NotAuthenticated")) {
    return errorsI18n.session_unknown;
  }
  if (code && code !== "SERVER_ERROR") {
    return `Azione rifiutata dal server (${code}). Riprova tra poco.`;
  }
  return errorsI18n.server_rejected;
}

export function extractApiErrorCode(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return "";
}

export function shortGameActionReason(code: string): string {
  if (code.includes("GamePaused")) return "partita in pausa";
  if (code.includes("CardNotAllowed") || code.includes("MustFollowColor")) {
    return "carta non consentita";
  }
  if (code.includes("NotYourTurn")) return "non è il tuo turno";
  if (code.includes("InvalidAction")) return "azione non valida in questa fase";
  return code || "errore del server";
}

export const MAX_EVENTS_HISTORY = 100;

const PHASE_ORDER: Record<GameBoardState["status"], number> = {
  WAITING: 0,
  CHOOSING_TRUMP: 1,
  BIDDING: 2,
  PLAYING: 3,
  ROUND_SCORED: 4,
  GAME_ENDED: 5,
  ABORTED: 5,
};

function isTerminalStatus(status: GameBoardState["status"]): boolean {
  return status === "GAME_ENDED" || status === "ABORTED";
}

export function resolveTrickStarterId(params: {
  status: GameBoardState["status"];
  round: number;
  table: PlayedCardEntry[];
  currentTurnPlayerId: number | null;
  lastTrickWinnerId: number | null;
  revealedTrickEntries?: PlayedCardEntry[] | null;
  players: ReadonlyArray<{ id: number }>;
}): number | null {
  const {
    status,
    round,
    table,
    currentTurnPlayerId,
    lastTrickWinnerId,
    revealedTrickEntries,
    players,
  } = params;
  if (revealedTrickEntries && revealedTrickEntries.length > 0) {
    return revealedTrickEntries[0].playerId;
  }
  if (status === "PLAYING") {
    return (
      table[0]?.playerId ??
      currentTurnPlayerId ??
      lastTrickWinnerId ??
      (players.length > 0
        ? (players[(round - 1) % players.length]?.id ?? null)
        : null)
    );
  }
  if (
    (status === "BIDDING" || status === "CHOOSING_TRUMP") &&
    players.length > 0
  ) {
    return players[(round - 1) % players.length]?.id ?? null;
  }
  return null;
}

export function isWinningPlayer(
  sortedScoreboard: ReadonlyArray<{ id: number; score: number }>,
  playerId?: number | null,
): boolean {
  if (
    playerId === null ||
    playerId === undefined ||
    sortedScoreboard.length === 0
  ) {
    return false;
  }
  const topScore = sortedScoreboard[0].score;
  return sortedScoreboard.some(
    (item) => item.id === playerId && item.score === topScore,
  );
}

/**
 * Pure reducer function that advances GameBoardState based on an incoming EventMessage.
 *
 * Designed to be lean, predictable, and fully testable:
 * Given a history of EventMessages and myPlayerId, it constructs the current game state.
 */
import { t } from "@/ui/i18n/core";

const errorsI18n = t("errors");

export function gameReducer(
  state: GameBoardState,
  eventMessage: EventMessage,
  myPlayerId: number,
): GameBoardState {
  const { event } = eventMessage;
  const action = event.action;
  const fields = (event.fields ?? {}) as Record<string, unknown>;
  const eventPlayerId = (event.playerId ?? fields.playerId) as
    number | undefined;
  const destinationPlayerId = (event.destinationId ?? fields.destinationId) as
    number | undefined;

  const updatedHistory = [...state.eventsHistory, eventMessage].slice(
    -MAX_EVENTS_HISTORY,
  );

  switch (action) {
    case "GameStarted": {
      return {
        ...initialGameBoardState,
        status: "WAITING",
        eventsHistory: updatedHistory,
      };
    }

    case "RoundStarted": {
      const newRound = Number(fields.round ?? state.round);
      return {
        ...state,
        round: newRound,
        table: [],
        winningCard: null,
        followingColor: null,
        bids: {},
        tricksWon: {},
        lastTrick: null,
        lastError: null,
        invalidBid: null,
        currentTurn: { actionType: "NONE", playerId: null, isMyTurn: false },
        eventsHistory: updatedHistory,
      };
    }

    case "CardsDealt": {
      // CardsDealt is DestinationScoped (private to destinationId)
      const targetDestinationId = event.destinationId ?? fields.playerId;
      const isForMe = targetDestinationId === myPlayerId;

      if (!isForMe) {
        return { ...state, eventsHistory: updatedHistory };
      }

      const dealtTrump = (fields.trump ?? null) as Trump | null;
      return {
        ...state,
        round: Number(fields.round ?? state.round),
        hand: (fields.hand as Card[]) ?? [],
        legalCards: [],
        trump: dealtTrump,
        effectiveTrumpColor: getTrumpColor(dealtTrump),
        table: [],
        winningCard: null,
        followingColor: null,
        bids: {},
        tricksWon: {},
        lastError: null,
        invalidBid: null,
        eventsHistory: updatedHistory,
      };
    }

    case "WaitingForTrump": {
      if (isTerminalStatus(state.status)) {
        return { ...state, eventsHistory: updatedHistory };
      }
      const dealerId = destinationPlayerId;
      if (dealerId === undefined)
        return { ...state, eventsHistory: updatedHistory };
      return {
        ...state,
        status: "CHOOSING_TRUMP",
        currentTurn: {
          actionType: "CHOOSE_TRUMP",
          playerId: dealerId,
          isMyTurn: dealerId === myPlayerId,
        },
        eventsHistory: updatedHistory,
      };
    }

    case "TrumpColorResolved": {
      const chosenColor = fields.color as CardColor;
      const actorId = Number(eventPlayerId);
      const isTurnHolder =
        !Number.isNaN(actorId) && state.currentTurn.playerId === actorId;
      const resolvedTrump: Trump | null =
        state.trump !== null && "card" in state.trump
          ? {
              type: "WizardResolved",
              card: state.trump.card,
              color: chosenColor,
            }
          : state.trump;
      return {
        ...state,
        trump: resolvedTrump,
        effectiveTrumpColor: getTrumpColor(resolvedTrump) ?? chosenColor,
        lastTrick: null,
        currentTurn: isTurnHolder
          ? { actionType: "NONE", playerId: null, isMyTurn: false }
          : state.currentTurn,
        eventsHistory: updatedHistory,
      };
    }

    case "PhaseChanged": {
      if (isTerminalStatus(state.status)) {
        return { ...state, eventsHistory: updatedHistory };
      }
      const phaseName = String(fields.phaseName ?? "");
      let newStatus = state.status;
      if (phaseName === "ChoosingTrump") newStatus = "CHOOSING_TRUMP";
      else if (phaseName === "Bidding") newStatus = "BIDDING";
      else if (phaseName === "Playing") newStatus = "PLAYING";

      return {
        ...state,
        status: newStatus,
        eventsHistory: updatedHistory,
      };
    }

    case "TurnOf": {
      const activeId =
        typeof eventPlayerId === "number" &&
        !Number.isNaN(Number(eventPlayerId))
          ? Number(eventPlayerId)
          : null;
      if (activeId === null) return { ...state, eventsHistory: updatedHistory };
      const requested = String(fields.actionRequested ?? "");
      let actionType: GameBoardState["currentTurn"]["actionType"] = "NONE";
      let status = state.status;
      if (requested === "PlaceBid") {
        actionType = "BID";
        status = "BIDDING";
      } else if (requested === "PlayCard") {
        actionType = "PLAY_CARD";
        status = "PLAYING";
      } else if (requested === "ResolveTrumpColor") {
        actionType = "CHOOSE_TRUMP";
        status = "CHOOSING_TRUMP";
      }
      if (actionType === "NONE")
        return { ...state, eventsHistory: updatedHistory };
      const nextStatus =
        PHASE_ORDER[status] >= PHASE_ORDER[state.status]
          ? status
          : state.status;
      return {
        ...state,
        status: nextStatus,
        currentTurn: {
          actionType,
          playerId: activeId,
          isMyTurn: activeId === myPlayerId,
        },
        eventsHistory: updatedHistory,
      };
    }

    case "WaitingForBid": {
      if (isTerminalStatus(state.status)) {
        return { ...state, eventsHistory: updatedHistory };
      }
      const bidderId = destinationPlayerId;
      if (bidderId === undefined)
        return { ...state, eventsHistory: updatedHistory };
      const invalidBid = parseInvalidBidField(fields.invalidBid);
      return {
        ...state,
        status: "BIDDING",
        currentTurn: {
          actionType: "BID",
          playerId: bidderId,
          isMyTurn: bidderId === myPlayerId,
        },
        invalidBid,
        eventsHistory: updatedHistory,
      };
    }

    case "BidPlaced": {
      const bidderId = Number(eventPlayerId);
      const bidAmount = Number(fields.bid ?? 0);
      const isTurnHolder = state.currentTurn.playerId === bidderId;
      return {
        ...state,
        bids: {
          ...state.bids,
          [bidderId]: bidAmount,
        },
        lastTrick: null,
        currentTurn: isTurnHolder
          ? { actionType: "NONE", playerId: null, isMyTurn: false }
          : state.currentTurn,
        lastError: null,
        invalidBid: null,
        eventsHistory: updatedHistory,
      };
    }

    case "WaitingForCard": {
      if (isTerminalStatus(state.status)) {
        return { ...state, eventsHistory: updatedHistory };
      }
      const activePlayerId = destinationPlayerId;
      if (activePlayerId === undefined)
        return { ...state, eventsHistory: updatedHistory };
      const isMyTurn = activePlayerId === myPlayerId;
      const legalCards = isMyTurn
        ? ((fields.legalCards as Card[]) ?? [])
        : state.legalCards;

      return {
        ...state,
        status: "PLAYING",
        currentTurn: {
          actionType: "PLAY_CARD",
          playerId: activePlayerId,
          isMyTurn,
        },
        legalCards: isMyTurn ? legalCards : state.legalCards,
        eventsHistory: updatedHistory,
      };
    }

    case "CardPlayed": {
      const cardPlayerId = Number(eventPlayerId);
      const playedCard = fields.card as Card;
      const winningCard = (fields.winningCard as Card | undefined) ?? null;
      const followingColor =
        (fields.followingColor as CardColor | undefined) ?? null;

      // If it was my card, remove it from my hand and clear legalCards
      let newHand = state.hand;
      let newLegal = state.legalCards;
      if (cardPlayerId === myPlayerId) {
        newHand = state.hand.filter((c) => !cardEquals(c, playedCard));
        newLegal = [];
      }

      const isTurnHolder = state.currentTurn.playerId === cardPlayerId;
      const nextTurn = isTurnHolder
        ? { actionType: "NONE" as const, playerId: null, isMyTurn: false }
        : state.currentTurn;

      // Defensive guard: if TrickWon arrived before this CardPlayed, attach it to lastTrick instead of the new table.
      if (
        state.lastTrick !== null &&
        state.table.length === 0 &&
        isCardInList(playedCard, state.lastTrick.cards)
      ) {
        const alreadyInLastTrick = state.lastTrick.entries.some(
          (entry) =>
            entry.playerId === cardPlayerId &&
            cardEquals(entry.card, playedCard),
        );
        const updatedEntries = alreadyInLastTrick
          ? state.lastTrick.entries
          : [
              ...state.lastTrick.entries,
              { playerId: cardPlayerId, card: playedCard },
            ];
        return {
          ...state,
          hand: newHand,
          legalCards: newLegal,
          lastTrick: {
            ...state.lastTrick,
            entries: updatedEntries,
            winningCard: state.lastTrick.winningCard ?? winningCard,
          },
          currentTurn: nextTurn,
          lastError: null,
          eventsHistory: updatedHistory,
        };
      }

      const alreadyOnTable = state.table.some(
        (entry) =>
          entry.playerId === cardPlayerId && cardEquals(entry.card, playedCard),
      );
      const newTable = alreadyOnTable
        ? state.table
        : [...state.table, { playerId: cardPlayerId, card: playedCard }];

      return {
        ...state,
        table: newTable,
        winningCard,
        followingColor,
        hand: newHand,
        legalCards: newLegal,
        lastTrick: null,
        currentTurn: nextTurn,
        lastError: null,
        eventsHistory: updatedHistory,
      };
    }

    case "TrickWon": {
      const winnerId = Number(fields.winnerId ?? eventPlayerId);
      const tricksCount = Number(fields.tricksWon ?? 0);
      const trickedCards = (fields.trickedCards as Card[]) ?? [];

      return {
        ...state,
        tricksWon: {
          ...state.tricksWon,
          [winnerId]: tricksCount,
        },
        lastTrick: {
          winnerId,
          cards: trickedCards,
          tricksWon: tricksCount,
          entries: state.table,
          winningCard: state.winningCard,
          bids: state.bids,
          tricksSnapshot: {
            ...state.tricksWon,
            [winnerId]: tricksCount,
          },
          round: state.round,
        },
        table: [],
        winningCard: null,
        followingColor: null,
        eventsHistory: updatedHistory,
      };
    }

    case "RoundScored": {
      const scoreboard = (fields.scoreboard ?? {}) as Scoreboard;
      if (isTerminalStatus(state.status)) {
        return {
          ...state,
          scoreboard: state.scoreboard ?? scoreboard,
          eventsHistory: updatedHistory,
        };
      }
      return {
        ...state,
        status: "ROUND_SCORED",
        scoreboard,
        currentTurn: {
          actionType: "NONE",
          playerId: null,
          isMyTurn: false,
        },
        invalidBid: null,
        eventsHistory: updatedHistory,
      };
    }

    case "GameEnded": {
      const finalScores = (fields.finalScores ?? {}) as Scoreboard;
      return {
        ...state,
        status: "GAME_ENDED",
        scoreboard: finalScores,
        lastTrick: null,
        currentTurn: {
          actionType: "NONE",
          playerId: null,
          isMyTurn: false,
        },
        invalidBid: null,
        eventsHistory: updatedHistory,
      };
    }

    case "ActionFailed": {
      const targetDest = (event.destinationId ??
        event.playerId ??
        fields.destinationId ??
        fields.playerId) as number | undefined;
      const isForMe = targetDest === myPlayerId;
      if (!isForMe) return { ...state, eventsHistory: updatedHistory };

      const reasonObj = fields.reason as
        { error?: unknown; round?: unknown; bid?: unknown } | undefined;
      const errorTag =
        typeof reasonObj?.error === "string" ? reasonObj.error : "";
      let errorMsg: string;
      if (errorTag === "InvalidBid") {
        const round = Number(reasonObj?.round ?? state.round);
        const bid = Number(reasonObj?.bid ?? NaN);
        errorMsg = Number.isNaN(bid)
          ? `Puntata non valida al Round ${round} - la somma delle puntate non può essere uguale al numero di carte (${round}).`
          : formatInvalidBidError(round, bid);
      } else if (errorTag.includes("InvalidBid")) {
        errorMsg = `Puntata non valida al Round ${state.round} - la somma delle puntate non può essere uguale al numero di carte (${state.round}).`;
      } else if (errorTag) {
        errorMsg = `Azione non valida: ${errorTag}`;
      } else {
        errorMsg = errorsI18n.UNKNOWN_ERROR;
      }

      return {
        ...state,
        lastError: errorMsg,
        eventsHistory: updatedHistory,
      };
    }

    case "GameAborted": {
      const reason = String(fields.reason ?? errorsI18n.game_aborted_server);
      return {
        ...state,
        status: "ABORTED",
        lastError: `Game aborted: ${reason}`,
        currentTurn: {
          actionType: "NONE",
          playerId: null,
          isMyTurn: false,
        },
        eventsHistory: updatedHistory,
      };
    }

    default: {
      return {
        ...state,
        eventsHistory: updatedHistory,
      };
    }
  }
}
