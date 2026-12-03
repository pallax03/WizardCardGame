"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLobbySession } from "@/features/lobby-session";
import { buildPlayersMap } from "@/features/lobby-session/presence";
import type { EventMessage } from "@/features/chat/types";
import {
  chooseTrumpColor,
  getBestBidHint,
  getBestCardHint,
  getBestTrumpHint,
  getPlayerGameSnapshot,
  placeBid,
  playCard,
} from "../api";
import {
  cardToString,
  extractApiErrorCode,
  formatGameActionError,
  formatInvalidBidError,
  gameReducer,
  initialGameBoardState,
  isCardInList,
  parseInvalidBid,
  shortGameActionReason,
} from "../state/gameReducer";
import { mapSnapshotToBoardState } from "../state/snapshotMapper";
import type {
  Card,
  CardColor,
  GameBoardState,
  PlayedCardEntry,
} from "../types";
import { t } from "@/ui/i18n/core";

/** Secondi di pausa a fine presa: il tavolo resta visibile prima di pulirsi. */
export const TRICK_REVEAL_SECONDS = 6;

/** Dedicated timeout matching engine GameConfiguration.BOT_TURN_TIMEOUT_SECONDS. */
const BOT_TURN_TIMEOUT_SECONDS = 12;

const gameI18n = t("game");

export function useGameBoard(customPlayerId?: number) {
  const {
    messages,
    playerId: sessionPlayerId,
    lobby,
    lobbyId,
    connectionState,
    connectedPlayerIds,
  } = useLobbySession();

  const resolvedPlayerId = customPlayerId ?? sessionPlayerId;
  const playerId: number | null = resolvedPlayerId ?? null;
  const reducerPlayerId = playerId ?? -1;

  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [bidInput, setBidInput] = useState<number>(0);
  const [selectedColor, setSelectedColor] = useState<CardColor>("Red");
  const [hintedBid, setHintedBid] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const [bidErrorRaw, setBidErrorRaw] = useState<{
    round: number;
    message: string;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [bidAckRound, setBidAckRound] = useState<number | null>(null);
  const [snapshotState, setSnapshotState] = useState<GameBoardState | null>(
    null,
  );
  const [snapshotBaseline, setSnapshotBaseline] = useState(0);
  const [isRestoring, setIsRestoring] = useState(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [hintedCard, setHintedCard] = useState<Card | null>(null);
  const [hintMeta, setHintMeta] = useState<{
    round: number;
    status: string;
    playerId: number | null;
    action: string;
  } | null>(null);
  const [isHintLoading, setIsHintLoading] = useState<boolean>(false);
  const [hintError, setHintError] = useState<string | null>(null);

  const [revealedTrick, setRevealedTrick] = useState<{
    id: number;
    entries: PlayedCardEntry[];
    winningCard: Card | null;
    winnerId: number;
    bids: Record<number, number>;
    tricksSnapshot: Record<number, number>;
    round: number;
  } | null>(null);
  const [revealSecondsLeft, setRevealSecondsLeft] = useState(0);
  const [handledTrickWonCount, setHandledTrickWonCount] = useState(0);
  const trickWonCountRef = useRef(0);
  const revealIdRef = useRef(0);

  const dismissRevealedTrick = useCallback(() => {
    setRevealedTrick(null);
    setRevealSecondsLeft(0);
  }, []);

  const gameEvents = useMemo(
    () => messages.filter((m): m is EventMessage => m.type === "event"),
    [messages],
  );

  const trickWonCount = useMemo(
    () => gameEvents.filter((e) => e.event.action === "TrickWon").length,
    [gameEvents],
  );

  const gameEventsLengthRef = useRef(0);
  const snapshotRequestIdRef = useRef(0);
  const hasConnectedRef = useRef(false);
  const hasSnapshotRef = useRef(false);

  useEffect(() => {
    gameEventsLengthRef.current = gameEvents.length;
  }, [gameEvents.length]);

  useEffect(() => {
    hasSnapshotRef.current = snapshotState !== null;
  }, [snapshotState]);

  const refreshSnapshot = useCallback(
    async (reason: string = "manual") => {
      if (playerId === null || playerId === undefined) return;
      if (!lobbyId) return;
      const requestId = (snapshotRequestIdRef.current += 1);
      const baselineAtStart = gameEventsLengthRef.current;
      setIsRestoring(true);
      setSnapshotError(null);
      try {
        const snapshot = await getPlayerGameSnapshot(lobbyId);
        if (snapshotRequestIdRef.current !== requestId) return;
        if (snapshot) {
          setSnapshotState(mapSnapshotToBoardState(snapshot, playerId));
          setSnapshotBaseline(baselineAtStart);
        } else {
          setSnapshotBaseline(baselineAtStart);
        }
      } catch (error) {
        if (snapshotRequestIdRef.current !== requestId) return;
        const msg = error instanceof Error ? error.message : String(error);
        setSnapshotError(`Ripristino stato fallito (${reason}): ${msg}`);
      } finally {
        if (snapshotRequestIdRef.current === requestId) setIsRestoring(false);
      }
    },
    [lobbyId, playerId],
  );

  const sessionKeyRef = useRef(`${lobbyId}:${playerId ?? ""}`);

  useEffect(() => {
    const nextKey = `${lobbyId}:${playerId ?? ""}`;
    if (sessionKeyRef.current === nextKey) return;
    sessionKeyRef.current = nextKey;
    queueMicrotask(() => {
      snapshotRequestIdRef.current += 1;
      setSnapshotState(null);
      setSnapshotBaseline(0);
      setSnapshotError(null);
      setIsRestoring(false);
      setBidAckRound(null);
      setBidErrorRaw(null);
      setActionError(null);
      setHintedCard(null);
      setHintedBid(null);
      setHintMeta(null);
      setHintError(null);
      setIsHintLoading(false);
      hasConnectedRef.current = false;
      trickWonCountRef.current = 0;
      setHandledTrickWonCount(0);
      setRevealedTrick(null);
      setRevealSecondsLeft(0);
    });
  }, [lobbyId, playerId]);

  useEffect(() => {
    if (playerId === null || playerId === undefined) return;
    queueMicrotask(() => {
      void refreshSnapshot("mount");
    });
  }, [refreshSnapshot, playerId]);

  useEffect(() => {
    if (connectionState !== "open") return;
    const isFirstOpen = !hasConnectedRef.current;
    hasConnectedRef.current = true;
    if (isFirstOpen && hasSnapshotRef.current) return;
    const reason = isFirstOpen ? "mount" : "reconnect";
    queueMicrotask(() => {
      void refreshSnapshot(reason);
    });
  }, [connectionState, refreshSnapshot]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (reason: string) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void refreshSnapshot(reason), 300);
    };
    const onForeground = () => {
      if (document.visibilityState === "visible") schedule("foreground");
    };
    const onOnline = () => schedule("online");
    document.addEventListener("visibilitychange", onForeground);
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onOnline);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onForeground);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onOnline);
    };
  }, [refreshSnapshot]);

  const eventBasedState = useMemo<GameBoardState>(() => {
    return gameEvents.reduce(
      (state, event) => gameReducer(state, event, reducerPlayerId),
      initialGameBoardState,
    );
  }, [gameEvents, reducerPlayerId]);

  const gameState = useMemo<GameBoardState>(() => {
    if (!snapshotState) return eventBasedState;
    const baseSnapshot: GameBoardState = {
      ...snapshotState,
      lastTrick: snapshotState.lastTrick ?? eventBasedState.lastTrick,
    };
    const tail =
      snapshotBaseline <= gameEvents.length
        ? gameEvents.slice(snapshotBaseline)
        : gameEvents;
    return tail.reduce(
      (state, event) => gameReducer(state, event, reducerPlayerId),
      baseSnapshot,
    );
  }, [
    snapshotState,
    snapshotBaseline,
    gameEvents,
    eventBasedState,
    reducerPlayerId,
  ]);

  const turnTimerDuration = useMemo(() => {
    if (!lobby?.configuration) return null;
    const activePlayerId = gameState.currentTurn.playerId;
    if (activePlayerId === null || activePlayerId === undefined) return null;
    const timer = Number(lobby.configuration.timer);
    const player = lobby.players.find(
      (candidate) => candidate.id === activePlayerId,
    );
    if (!Number.isFinite(timer) || timer <= 0 || !player) return null;
    if (player.difficulty) return Math.min(BOT_TURN_TIMEOUT_SECONDS, timer);
    const strikes = Math.max(0, Number(player.strikes ?? 0));
    return Math.max(1, timer / 2 ** strikes);
  }, [gameState.currentTurn.playerId, lobby]);

  // Track when the current turn started using a ref.
  // Set once when the turn key changes, never reset for the same turn.
  const turnDeadlineRef = useRef<number | null>(null);
  const turnKeyRef = useRef<string>("");

  const [turnTimerSeconds, setTurnTimerSeconds] = useState<number | null>(null);

  useEffect(() => {
    if (turnTimerDuration === null) {
      turnDeadlineRef.current = null;
      turnKeyRef.current = "";
      queueMicrotask(() => setTurnTimerSeconds(null));
      return;
    }

    const turnKey = `${gameState.currentTurn.playerId}-${gameState.currentTurn.actionType}-${gameState.round}-${turnTimerDuration}`;

    if (turnKey !== turnKeyRef.current) {
      turnKeyRef.current = turnKey;
      turnDeadlineRef.current = Date.now() + turnTimerDuration * 1000;
    }

    const deadline = turnDeadlineRef.current!;
    const initialSeconds = Math.max(
      0,
      Math.ceil((deadline - Date.now()) / 1000),
    );
    queueMicrotask(() => setTurnTimerSeconds(initialSeconds));
    const interval = setInterval(() => {
      setTurnTimerSeconds(
        Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
      );
    }, 200);
    return () => clearInterval(interval);
  }, [
    turnTimerDuration,
    gameState.currentTurn.playerId,
    gameState.currentTurn.actionType,
    gameState.round,
  ]);

  useEffect(() => {
    if (gameState.status === "ABORTED") {
      trickWonCountRef.current = trickWonCount;
      queueMicrotask(() => {
        setHandledTrickWonCount(trickWonCount);
        setRevealedTrick(null);
        setRevealSecondsLeft(0);
      });
      return;
    }

    const snapshot = gameState.lastTrick;

    if (trickWonCount <= trickWonCountRef.current) {
      if (trickWonCount < trickWonCountRef.current) {
        trickWonCountRef.current = trickWonCount;
        queueMicrotask(() => {
          setHandledTrickWonCount(trickWonCount);
          setRevealedTrick(null);
          setRevealSecondsLeft(0);
        });
      } else if (
        revealedTrick &&
        snapshot &&
        snapshot.round === revealedTrick.round &&
        snapshot.winnerId === revealedTrick.winnerId &&
        snapshot.entries.length > revealedTrick.entries.length
      ) {
        queueMicrotask(() => {
          setRevealedTrick((prev) =>
            prev &&
            prev.round === snapshot.round &&
            prev.winnerId === snapshot.winnerId
              ? {
                  ...prev,
                  entries: snapshot.entries,
                  winningCard: snapshot.winningCard ?? prev.winningCard,
                }
              : prev,
          );
        });
      }
      return;
    }

    if (
      !snapshot ||
      (snapshot.entries.length === 0 && snapshot.cards.length === 0)
    ) {
      return;
    }
    trickWonCountRef.current = trickWonCount;
    revealIdRef.current += 1;
    const nextRevealId = revealIdRef.current;
    const { entries, winningCard, winnerId, bids, tricksSnapshot, round } =
      snapshot;
    queueMicrotask(() => {
      setHandledTrickWonCount(trickWonCount);
      setRevealedTrick({
        id: nextRevealId,
        entries,
        winningCard,
        winnerId,
        bids,
        tricksSnapshot,
        round,
      });
      setRevealSecondsLeft(TRICK_REVEAL_SECONDS);
    });
  }, [trickWonCount, gameState.lastTrick, gameState.status, revealedTrick]);

  const activeRevealId = revealedTrick?.id ?? null;

  useEffect(() => {
    if (activeRevealId === null) return;
    const deadline = Date.now() + TRICK_REVEAL_SECONDS * 1000;
    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRevealSecondsLeft(remaining);
      if (remaining <= 0) {
        setRevealedTrick(null);
      }
    }, 200);
    const timeout = setTimeout(() => {
      setRevealedTrick(null);
      setRevealSecondsLeft(0);
    }, TRICK_REVEAL_SECONDS * 1000);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [activeRevealId]);

  useEffect(() => {
    if (
      revealedTrick &&
      (!gameState.lastTrick || gameState.status === "ABORTED")
    ) {
      queueMicrotask(() => dismissRevealedTrick());
    }
  }, [
    gameState.lastTrick,
    gameState.status,
    revealedTrick,
    dismissRevealedTrick,
  ]);

  const isTrickRevealPending =
    gameState.status !== "ABORTED" &&
    trickWonCount > handledTrickWonCount &&
    Boolean(
      gameState.lastTrick &&
      (gameState.lastTrick.entries.length > 0 ||
        gameState.lastTrick.cards.length > 0),
    );

  const isMyTurn = gameState.currentTurn.isMyTurn && playerId !== null;
  const hasAlreadyBid =
    playerId !== null && gameState.bids[playerId] !== undefined;
  const bidAckedThisRound = bidAckRound === gameState.round;
  const canChooseTrump =
    isMyTurn &&
    gameState.currentTurn.actionType === "CHOOSE_TRUMP" &&
    gameState.status === "CHOOSING_TRUMP";
  const canBid =
    isMyTurn &&
    gameState.currentTurn.actionType === "BID" &&
    gameState.status === "BIDDING" &&
    !hasAlreadyBid &&
    !bidAckedThisRound;
  const canPlay =
    isMyTurn &&
    gameState.currentTurn.actionType === "PLAY_CARD" &&
    gameState.status === "PLAYING";

  const bidsTotal = useMemo(
    () =>
      Object.values(gameState.bids).reduce(
        (sum, bid) => sum + Number(bid ?? 0),
        0,
      ),
    [gameState.bids],
  );

  const forbiddenBid = useMemo<number | null>(() => {
    if (playerId === null) return null;
    if (gameState.invalidBid !== null && gameState.invalidBid !== undefined) {
      return gameState.invalidBid;
    }
    const totalPlayers = lobby?.players.length ?? 0;
    if (totalPlayers <= 0) return null;
    if (gameState.status !== "BIDDING") return null;
    if (gameState.bids[playerId] !== undefined) return null;
    if (Object.keys(gameState.bids).length !== totalPlayers - 1) return null;
    const forbidden = gameState.round - bidsTotal;
    if (
      !Number.isInteger(forbidden) ||
      forbidden < 0 ||
      forbidden > gameState.round
    ) {
      return null;
    }
    return forbidden;
  }, [
    gameState.invalidBid,
    gameState.status,
    gameState.bids,
    gameState.round,
    lobby?.players.length,
    bidsTotal,
    playerId,
  ]);

  const bidWarning = useMemo<string | null>(() => {
    if (!canBid || forbiddenBid === null || forbiddenBid === undefined)
      return null;
    return (
      `La puntata ${forbiddenBid} non è valida: con ${bidsTotal} già puntati, ` +
      `la somma (${bidsTotal} + ${forbiddenBid}) sarebbe uguale al numero di carte del Round ${gameState.round}.`
    );
  }, [canBid, forbiddenBid, bidsTotal, gameState.round]);

  const bidError = useMemo<string | null>(() => {
    if (!bidErrorRaw) return null;
    if (playerId === null) return null;
    if (bidErrorRaw.round !== gameState.round) return null;
    if (gameState.bids[playerId] !== undefined) return null;
    return bidErrorRaw.message;
  }, [bidErrorRaw, gameState.round, gameState.bids, playerId]);

  const setBidError = useCallback(
    (message: string | null) => {
      if (message === null) {
        setBidErrorRaw(null);
      } else {
        setBidErrorRaw({ round: gameState.round, message });
      }
    },
    [gameState.round],
  );

  const lobbyWarning = useMemo<string | null>(() => {
    if (lobby?.status === "PAUSED") {
      return gameI18n.paused_returning;
    }
    if (lobby?.status === "DISCONNECTING") {
      return gameI18n.player_disconnected_play;
    }
    return null;
  }, [lobby?.status]);

  const playersMap = useMemo(() => {
    return buildPlayersMap(lobby?.players ?? [], connectedPlayerIds);
  }, [lobby?.players, connectedPlayerIds]);

  const turnPrompt = useMemo(() => {
    const activeId = gameState.currentTurn.playerId;
    const activePlayerName =
      activeId !== null
        ? (playersMap.get(activeId)?.name ?? `Player ${activeId}`)
        : "Unknown";

    if (isMyTurn) {
      switch (gameState.currentTurn.actionType) {
        case "CHOOSE_TRUMP":
          return gameI18n.turn_trump;
        case "BID":
          return `It is your turn to place your bid for Round ${gameState.round}!`;
        case "PLAY_CARD":
          return gameI18n.turn_play;
        default:
          return gameI18n.turn_your;
      }
    }

    if (activeId !== null) {
      switch (gameState.currentTurn.actionType) {
        case "CHOOSE_TRUMP":
          return `Waiting for ${activePlayerName} to choose Trump color...`;
        case "BID":
          return `Waiting for ${activePlayerName} to place a bid...`;
        case "PLAY_CARD":
          return `Waiting for ${activePlayerName} to play a card...`;
        default:
          return `Waiting for ${activePlayerName}...`;
      }
    }

    if (gameState.status === "WAITING") return gameI18n.waiting_begin;
    if (gameState.status === "ROUND_SCORED") return gameI18n.round_completed;
    if (gameState.status === "GAME_ENDED") return gameI18n.game_finished;
    if (gameState.status === "ABORTED") return gameI18n.game_aborted;

    return gameI18n.waiting_server;
  }, [
    gameState.currentTurn,
    gameState.round,
    gameState.status,
    isMyTurn,
    playersMap,
  ]);

  const handleChooseTrump = useCallback(
    async (color?: CardColor) => {
      const colorToChoose = color ?? selectedColor;
      try {
        setIsSubmitting(true);
        setActionStatus(`Choosing trump color ${colorToChoose}...`);
        await chooseTrumpColor(lobbyId, colorToChoose);
        setActionError(null);
        setActionStatus(`Trump color chosen: ${colorToChoose}`);
      } catch (error) {
        const code = extractApiErrorCode(error);
        const msg = error instanceof Error ? error.message : String(error);
        if (code) {
          setActionError(formatGameActionError(code, gameState.round));
          setActionStatus(
            `Briscola rifiutata: ${shortGameActionReason(code)}.`,
          );
        } else {
          setActionStatus(`Error choosing trump: ${msg}`);
        }
      } finally {
        setIsSubmitting(false);
      }
    },
    [lobbyId, selectedColor, gameState.round],
  );

  const handlePlaceBid = useCallback(
    async (bid?: number) => {
      if (playerId === null) return;
      const bidToPlace = bid !== undefined ? bid : bidInput;
      if (gameState.status !== "BIDDING" || !isMyTurn) {
        setActionStatus(gameI18n.not_your_turn_bid);
        return;
      }
      if (
        gameState.bids[playerId] !== undefined ||
        bidAckRound === gameState.round
      ) {
        setActionStatus(`Hai già puntato per il Round ${gameState.round}.`);
        return;
      }
      if (
        forbiddenBid !== null &&
        forbiddenBid !== undefined &&
        bidToPlace === forbiddenBid
      ) {
        const friendly = formatInvalidBidError(gameState.round, bidToPlace);
        setBidError(friendly);
        setActionStatus(
          `Puntata ${bidToPlace} rifiutata: non valida per il Round ${gameState.round}.`,
        );
        return;
      }
      try {
        setIsSubmitting(true);
        setActionStatus(`Placing bid ${bidToPlace}...`);
        await placeBid(lobbyId, bidToPlace);
        setBidAckRound(gameState.round);
        setBidError(null);
        setActionError(null);
        setActionStatus(`Bid placed successfully: ${bidToPlace}`);
      } catch (error) {
        const code = extractApiErrorCode(error);
        const msg = error instanceof Error ? error.message : String(error);
        const isInvalidBid =
          code.includes("InvalidBid") || msg.includes("InvalidBid");
        if (isInvalidBid) {
          const parsed = parseInvalidBid(`${code} ${msg}`);
          const round = parsed ? parsed.round : gameState.round;
          const invalid = parsed ? parsed.bid : bidToPlace;
          const friendly = formatInvalidBidError(round, invalid);
          setBidError(friendly);
          setActionStatus(
            `Puntata ${invalid} rifiutata: non valida per il Round ${round}.`,
          );
        } else if (code) {
          const friendly = formatGameActionError(
            code,
            gameState.round,
            bidToPlace,
          );
          setBidError(friendly);
          setActionStatus(
            `Puntata ${bidToPlace} rifiutata: ${shortGameActionReason(code)}.`,
          );
        } else {
          setActionStatus(`Error placing bid: ${msg}`);
        }
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      bidAckRound,
      bidInput,
      forbiddenBid,
      gameState.bids,
      gameState.round,
      gameState.status,
      isMyTurn,
      lobbyId,
      playerId,
      setBidError,
    ],
  );

  const handlePlayCard = useCallback(
    async (card?: Card) => {
      const cardToPlay = card ?? selectedCard;
      if (!cardToPlay) {
        setActionStatus(gameI18n.select_card_first);
        return;
      }

      try {
        setIsSubmitting(true);
        setActionStatus(gameI18n.playing_card);
        await playCard(lobbyId, cardToPlay);
        setActionError(null);
        setActionStatus(gameI18n.card_played);
        setSelectedCard(null);
        setHintedCard(null);
        setHintMeta(null);
      } catch (error) {
        const code = extractApiErrorCode(error);
        const msg = error instanceof Error ? error.message : String(error);
        if (code) {
          setActionError(formatGameActionError(code, gameState.round));
          setActionStatus(`Carta rifiutata: ${shortGameActionReason(code)}.`);
        } else {
          setActionStatus(`Error playing card: ${msg}`);
        }
      } finally {
        setIsSubmitting(false);
      }
    },
    [gameState.round, lobbyId, selectedCard],
  );

  const isCardPlayable = useCallback(
    (card: Card) => {
      if (!canPlay) return false;
      if (gameState.legalCards.length === 0) return true;
      return isCardInList(card, gameState.legalCards);
    },
    [canPlay, gameState.legalCards],
  );

  const canRequestHint = isMyTurn && (canPlay || canBid || canChooseTrump);

  const requestHint = useCallback(async () => {
    if (!lobbyId || !isMyTurn || isHintLoading) return;
    if (!canPlay && !canBid && !canChooseTrump) {
      setHintError(gameI18n.hint_only_your_turn);
      return;
    }
    setIsHintLoading(true);
    setHintError(null);
    try {
      if (canPlay) {
        const hint = await getBestCardHint(lobbyId);
        if (!isCardInList(hint, gameState.hand)) {
          setHintedCard(null);
          setHintMeta(null);
          setHintError(gameI18n.hint_invalid_card);
        } else {
          setHintedCard(hint);
          setHintMeta({
            round: gameState.round,
            status: gameState.status,
            playerId: gameState.currentTurn.playerId,
            action: gameState.currentTurn.actionType,
          });
          setActionStatus(`💡 Suggerimento: gioca ${cardToString(hint)}.`);
        }
      } else if (canBid) {
        const hint = await getBestBidHint(lobbyId);
        setBidInput(hint);
        setHintedBid(hint);
        setHintMeta({
          round: gameState.round,
          status: gameState.status,
          playerId: gameState.currentTurn.playerId,
          action: gameState.currentTurn.actionType,
        });
        setActionStatus(`💡 Suggerimento: punta ${hint}.`);
      } else if (canChooseTrump) {
        const hint = await getBestTrumpHint(lobbyId);
        setSelectedColor(hint);
        setActionStatus(`💡 Suggerimento: scegli ${hint} come briscola.`);
      }
    } catch (error) {
      const code = extractApiErrorCode(error);
      const msg = error instanceof Error ? error.message : String(error);
      setHintError(
        code && code !== "SERVER_ERROR"
          ? `Suggerimento non disponibile (${shortGameActionReason(code)}).`
          : `Suggerimento non disponibile: ${msg}`,
      );
    } finally {
      setIsHintLoading(false);
    }
  }, [
    lobbyId,
    isMyTurn,
    isHintLoading,
    canPlay,
    canBid,
    canChooseTrump,
    gameState.hand,
    gameState.round,
    gameState.status,
    gameState.currentTurn,
  ]);

  /**
   * Carta suggerita effettivamente visibile: mostrata solo se il turno/fase/round
   * sono gli stessi della richiesta e la carta è ancora in mano. Così l'hint
   * decade da solo al cambio turno senza setState negli effect.
   */
  const visibleHintedCard = useMemo<Card | null>(() => {
    if (!hintedCard || !hintMeta) return null;
    if (hintMeta.round !== gameState.round) return null;
    if (hintMeta.status !== gameState.status) return null;
    if (hintMeta.playerId !== gameState.currentTurn.playerId) return null;
    if (hintMeta.action !== gameState.currentTurn.actionType) return null;
    if (!isCardInList(hintedCard, gameState.hand)) return null;
    return hintedCard;
  }, [
    hintedCard,
    hintMeta,
    gameState.round,
    gameState.status,
    gameState.currentTurn,
    gameState.hand,
  ]);

  const visibleHintedBid = useMemo<number | null>(() => {
    if (hintedBid === null || !hintMeta) return null;
    if (hintMeta.round !== gameState.round) return null;
    if (hintMeta.status !== gameState.status) return null;
    if (hintMeta.playerId !== gameState.currentTurn.playerId) return null;
    if (hintMeta.action !== gameState.currentTurn.actionType) return null;
    return hintedBid;
  }, [
    hintedBid,
    hintMeta,
    gameState.round,
    gameState.status,
    gameState.currentTurn,
  ]);

  return {
    lobbyId,
    playerId,
    connectionState,
    lobby,
    playersMap,
    gameState,
    gameEvents,
    turnTimerSeconds,
    turnTimerDuration,
    // Reveal di fine presa (tavolo congelato + conto alla rovescia)
    revealedTrick,
    isTrickRevealPending,
    revealSecondsLeft,
    dismissRevealedTrick,
    // Snapshot restore state
    isRestoring,
    snapshotError,
    hasSnapshot: snapshotState !== null,
    refreshSnapshot,
    // Turn & capability flags
    isMyTurn,
    canChooseTrump,
    canBid,
    canPlay,
    turnPrompt,
    isCardPlayable,
    // Bidding: puntata vietata (somma != round) e messaggi per il banner
    forbiddenBid,
    bidsTotal,
    bidWarning,
    bidError,
    setBidError,
    // Errori di azione (es. carta rifiutata con GamePaused) e stato lobby
    actionError,
    setActionError,
    lobbyWarning,
    // Interactive states
    selectedCard,
    setSelectedCard,
    bidInput,
    setBidInput,
    selectedColor,
    setSelectedColor,
    isSubmitting,
    actionStatus,
    setActionStatus,
    // Operations
    handleChooseTrump,
    handlePlaceBid,
    handlePlayCard,
    // AI hint (mossa migliore dal backend)
    hintedCard: visibleHintedCard,
    hintedBid: visibleHintedBid,
    setHintedCard,
    isHintLoading,
    hintError,
    canRequestHint,
    requestHint,
  };
}
