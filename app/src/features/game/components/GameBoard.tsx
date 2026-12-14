"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { motion } from "motion/react";
import type { BotTone } from "@wizard/protocol";
import { TRICK_REVEAL_SECONDS, useGameBoard } from "../hooks/useGameBoard";
import { isBotPlayer } from "@/features/lobby-session/presence";
import { PlayerAvatar } from "@/ui/components/player-avatar";
import { cardEquals, resolveTrickStarterId } from "../state/gameReducer";
import type { Card, CardColor } from "../types";
import { TrumpArea } from "./TrumpArea";
import { GamePlayerCard } from "./GamePlayerCard";
import { TablePlayedCard } from "./TablePlayedCard";
import { GameScoreboard } from "./GameScoreboard";
import { PlayerHand } from "./PlayerHand";
import { GameEndOverlay } from "./GameEndOverlay";
import { CountdownRing, DisconnectOverlay } from "./DisconnectOverlay";
import { Button } from "@/ui/components/button";
import {
  ArrowLeft,
  Check,
  Sparkles,
  Trophy,
  MessageCircle,
  AlertTriangle,
  X,
} from "lucide-react";
import { t } from "@/ui/i18n/core";
import { cn } from "@/lib/utils";
import { chatStore, useChatStore } from "@/features/chat/store";
import { selectTotalUnread } from "@/features/chat/model/selectors";
import { setMobileBubbleSlot } from "@/features/chat/model/mobileSlot";

const lobbyI18n = t("lobby");
const gameI18n = t("game");
const chatI18n = t("chat");

function phaseLabel(status: string): string {
  const s = lobbyI18n.pausedSummary;
  switch (status) {
    case "CHOOSING_TRUMP":
      return s.phaseChoosingTrump;
    case "BIDDING":
      return s.phaseBidding;
    case "PLAYING":
      return s.phasePlaying;
    case "ROUND_SCORED":
      return s.phaseRoundScored;
    case "GAME_ENDED":
      return s.phaseEnded;
    default:
      return s.phaseWaiting;
  }
}

interface GameBoardProps {
  customPlayerId?: number;
}

export function GameBoard({ customPlayerId }: GameBoardProps) {
  const router = useRouter();
  const {
    lobbyId,
    playerId,
    lobby,
    playersMap,
    gameState,
    revealedTrick,
    dismissRevealedTrick,
    isMyTurn,
    canChooseTrump,
    canBid,
    canPlay,
    turnTimerSeconds,
    turnTimerDuration,
    isCardPlayable,
    forbiddenBid,
    bidError,
    actionError,
    lobbyWarning,
    selectedCard,
    setSelectedCard,
    bidInput,
    setBidInput,
    setSelectedColor,
    isSubmitting,
    handleChooseTrump,
    handlePlaceBid,
    handlePlayCard,
    hintedCard,
    hintedBid,
    isHintLoading,
    hintError,
    canRequestHint,
    requestHint,
  } = useGameBoard(customPlayerId);

  const [isCardDragging, setIsCardDragging] = useState(false);
  const [isReturning, setIsReturning] = useState(false);
  const [isPausing, setIsPausing] = useState(false);
  const [pauseError, setPauseError] = useState<string | null>(null);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [scoreboardPlayer, setScoreboardPlayer] = useState<number | undefined>(
    undefined,
  );
  const unreadChatCount = useChatStore(selectTotalUnread);
  const badgePulseNonce = useChatStore((s) => s.badgePulseNonce);
  const isChatOpen = useChatStore((s) => s.isOpen);
  const tableRef = useRef<HTMLDivElement | null>(null);

  const players = useMemo(() => lobby?.players ?? [], [lobby?.players]);
  const myIndex = players.findIndex((p) => p.id === playerId);
  const orderedPlayers = useMemo(
    () =>
      myIndex !== -1
        ? [...players.slice(myIndex), ...players.slice(0, myIndex)]
        : players,
    [players, myIndex],
  );

  const isGameEnded =
    gameState.status === "GAME_ENDED" && revealedTrick === null;
  const isDisconnecting = lobby?.status === "DISCONNECTING";

  const totalPlayersCount = lobby?.players?.length || players.length || 0;
  const maxRound =
    totalPlayersCount > 0 ? Math.floor(60 / totalPlayersCount) : 0;

  const trickStarterId = useMemo<number | null>(
    () =>
      resolveTrickStarterId({
        status: gameState.status,
        round: gameState.round,
        table: gameState.table,
        currentTurnPlayerId: gameState.currentTurn.playerId,
        lastTrickWinnerId: gameState.lastTrick?.winnerId ?? null,
        revealedTrickEntries: revealedTrick?.entries ?? null,
        players,
      }),
    [
      revealedTrick,
      gameState.status,
      gameState.table,
      gameState.currentTurn.playerId,
      gameState.lastTrick?.winnerId,
      gameState.round,
      players,
    ],
  );

  const sortedScoreboard = useMemo(() => {
    if (!gameState.scoreboard) return [];
    return Object.entries(gameState.scoreboard)
      .map(([pIdStr, entries]) => {
        const pId = Number(pIdStr);
        const playerObj = playersMap.get(pId);
        const playerName =
          typeof playerObj === "object" && playerObj !== null
            ? playerObj.name
            : (playerObj ?? `Giocatore ${pId}`);

        let finalScore = 0;
        if (Array.isArray(entries) && entries.length > 0) {
          finalScore = Number(entries[entries.length - 1]?.score ?? 0);
        } else if (typeof entries === "number") {
          finalScore = entries;
        } else if (
          entries &&
          typeof entries === "object" &&
          "score" in entries
        ) {
          finalScore = Number((entries as { score: unknown }).score ?? 0);
        }

        return {
          id: pId,
          name: playerName,
          score: Number.isNaN(finalScore) ? 0 : finalScore,
        };
      })
      .sort((a, b) => b.score - a.score);
  }, [gameState.scoreboard, playersMap]);

  const handleReturnToLobby = async () => {
    if (isReturning) return;
    setIsReturning(true);
    try {
      const { discardPausedGameAction } = await import("@/features/lobby/api");
      await discardPausedGameAction(lobbyId);
    } catch {}
    router.push(lobbyId ? `/lobby/${lobbyId}` : "/");
  };

  const handleBackToLobby = async () => {
    if (isPausing || !lobbyId) return;
    setPauseError(null);
    if (lobby?.status === "IN_GAME" || lobby?.status === "DISCONNECTING") {
      setIsPausing(true);
      try {
        const { pauseGameAction } = await import("@/features/lobby/api");
        const { getErrorMessage } = await import("@/ui/i18n/errors");
        const result = await pauseGameAction(lobbyId);
        if (result.error) {
          setPauseError(getErrorMessage(result.error));
          setIsPausing(false);
          return;
        }
      } catch {
        setPauseError(gameI18n.pause_failed);
        setIsPausing(false);
        return;
      }
      setIsPausing(false);
    }
    router.push(`/lobby/${lobbyId}`);
  };

  const offlineNames = useMemo(() => {
    const names = (lobby?.players ?? [])
      .filter((p) => !p.difficulty && p.isOnline === false)
      .map((p) => p.name);
    return names.length > 0 ? names.join(", ") : "Un giocatore";
  }, [lobby?.players]);
  const disconnectTimerSeconds = lobby?.configuration?.timer ?? 30;

  const handleDropCard = (card: Card) => {
    setSelectedCard(null);
    void handlePlayCard(card);
  };

  const openChat = () => {
    chatStore.getState().openLobbyChat();
  };

  return (
    <div className="@container relative flex flex-col h-full w-full max-w-md sm:max-w-4xl lg:max-w-6xl mx-auto px-2 pb-2 sm:pb-4 space-y-2 sm:space-y-3 select-none overflow-hidden">
      <GameEndOverlay
        isGameEnded={isGameEnded}
        sortedScoreboard={sortedScoreboard}
        scoreboard={gameState.scoreboard}
        players={lobby?.players}
        playersMap={playersMap}
        playerId={playerId}
        onReturnToLobby={() => void handleReturnToLobby()}
        isReturning={isReturning}
      />

      {isChatOpen &&
        isMyTurn &&
        (canPlay || canBid || canChooseTrump) &&
        !isGameEnded &&
        !isDisconnecting && (
          <div className="pointer-events-none fixed inset-x-3 top-0 z-100 flex h-[max(3.5rem,calc(100svh-min(88svh,46rem)))] items-center justify-center sm:hidden">
            <button
              type="button"
              onClick={() => chatStore.getState().closeChat()}
              className="pointer-events-auto inline-flex cursor-pointer items-center gap-2 rounded-full border border-sky-400/70 bg-zinc-950/95 px-4 py-2 text-xs font-bold text-sky-200 shadow-[0_0_24px_rgba(56,189,248,0.3)] backdrop-blur-xl transition active:scale-95"
            >
              <span className="size-2 animate-pulse rounded-full bg-sky-400" />
              <span>{chatI18n.yourTurnBanner}</span>
              {turnTimerSeconds !== null && turnTimerSeconds !== undefined && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black tabular-nums",
                    turnTimerSeconds <= 5
                      ? "bg-rose-500/25 text-rose-300"
                      : "bg-sky-400/15 text-sky-300",
                  )}
                >
                  {turnTimerSeconds}s
                </span>
              )}
            </button>
          </div>
        )}

      {pauseError && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 p-2 rounded-xl border border-rose-700/60 bg-rose-950/90 text-rose-200 text-xs text-center shadow-xl backdrop-blur-md w-[90%] max-w-sm">
          <p className="font-semibold">⚠️ {pauseError}</p>
        </div>
      )}

      {/* TOP HEADER */}
      <div className="flex items-center justify-between mt-2 px-1">
        <div className="flex flex-1 items-center">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={lobbyI18n.disconnectOverlay.backToLobby}
            disabled={isPausing}
            onClick={() => void handleBackToLobby()}
            className="text-zinc-400 hover:text-white px-2 h-8"
          >
            <ArrowLeft className="size-4 mr-1" />
            <span className="text-xs hidden sm:inline">
              {lobbyI18n.disconnectOverlay.backToLobby}
            </span>
          </Button>
        </div>

        <div className="flex flex-col items-center">
          <span className="text-xs font-bold text-white tracking-widest uppercase">
            {lobbyI18n.pausedSummary.round(
              revealedTrick ? revealedTrick.round : gameState.round,
              maxRound || undefined,
            )}
          </span>
          <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest">
            {phaseLabel(gameState.status)}
          </span>
        </div>

        <div className="flex flex-1 items-center justify-end gap-2">
          {/* Global Chat Button */}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={openChat}
            className={`h-8 w-8 rounded-full border transition-colors relative ${
              unreadChatCount > 0
                ? "bg-sky-500/10 border-sky-500/40 text-sky-400 hover:bg-sky-500/20 shadow-[0_0_15px_-3px_rgba(56,189,248,0.4)]"
                : "bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:text-white"
            }`}
          >
            <MessageCircle className="size-4" />
            {badgePulseNonce > 0 && (
              <motion.span
                key={`pulse-${badgePulseNonce}`}
                initial={{ scale: 0.9, opacity: 0.85 }}
                animate={{ scale: 1.9, opacity: 0 }}
                transition={{ duration: 0.55, ease: "easeOut" }}
                className="pointer-events-none absolute inset-0 rounded-full border-2 border-sky-400"
              />
            )}
            {unreadChatCount > 0 && (
              <motion.span
                key={`badge-${unreadChatCount}-${badgePulseNonce}`}
                initial={{ scale: 1.35 }}
                animate={{ scale: 1 }}
                transition={{ type: "spring", stiffness: 500, damping: 22 }}
                className="absolute -top-1 -right-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-sky-500 px-1 text-[8px] font-bold text-white shadow-sm ring-2 ring-zinc-950"
              >
                {unreadChatCount > 9 ? "9+" : unreadChatCount}
              </motion.span>
            )}
          </Button>
        </div>
      </div>

      {/* PLAYER MATRIX TABLE */}
      <div className="grid grid-cols-3 sm:flex sm:flex-nowrap sm:justify-center gap-1.5 sm:gap-2.5 w-full">
        {orderedPlayers.map((player) => {
          const isCurrentTurn = gameState.currentTurn.playerId === player.id;
          const isTrickStarter = player.id === trickStarterId;
          const isMe = player.id === playerId;
          const sourceBids = revealedTrick
            ? revealedTrick.bids
            : gameState.bids;
          const sourceTricks = revealedTrick
            ? revealedTrick.tricksSnapshot
            : gameState.tricksWon;
          const lastScore = gameState.scoreboard?.[String(player.id)]?.at(-1);
          const score = lastScore ? lastScore.score : 0;
          const isAllZero = sortedScoreboard.every((s) => s.score === 0);
          const rank = isAllZero
            ? undefined
            : sortedScoreboard.findIndex((s) => s.score === score) + 1;

          let timerPct = 0;
          if (
            isCurrentTurn &&
            turnTimerSeconds !== null &&
            turnTimerSeconds !== undefined
          ) {
            const maxTime =
              turnTimerDuration ?? lobby?.configuration?.timer ?? 30;
            timerPct = Math.max(
              0,
              Math.min(100, (turnTimerSeconds / maxTime) * 100),
            );
          }

          return (
            <GamePlayerCard
              key={player.id}
              player={player}
              isMe={isMe}
              isCurrentTurn={isCurrentTurn}
              isTrickStarter={isTrickStarter}
              rank={rank}
              bid={sourceBids[player.id]}
              tricks={sourceTricks[player.id] ?? 0}
              score={score}
              timerPct={isCurrentTurn ? timerPct : undefined}
              isLowTime={Boolean(turnTimerSeconds && turnTimerSeconds <= 5)}
              hideAvatarOnMobile
              onClick={() => {
                setScoreboardPlayer(player.id);
                setShowScoreboard(true);
              }}
              className="w-full sm:flex-1 sm:min-w-0 sm:max-w-52"
            />
          );
        })}
      </div>

      {/* ERROR / WARNING OVERLAYS */}
      {(gameState.lastError || bidError || actionError || lobbyWarning) && (
        <div className="w-full flex justify-center z-40 my-1 animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2 max-w-sm bg-zinc-950/90 border border-rose-500/60 rounded-xl px-3 py-2 shadow-2xl backdrop-blur-md">
            <AlertTriangle className="size-4 text-rose-400 shrink-0" />
            <span className="text-[10px] font-semibold text-rose-200">
              {gameState.lastError ?? bidError ?? actionError ?? lobbyWarning}
            </span>
          </div>
        </div>
      )}

      {/* PLAY AREA (THE TABLE) */}
      <div
        ref={tableRef}
        className={`relative flex-1 min-h-0 w-full max-w-6xl mx-auto mt-2 sm:mt-4 flex flex-col lg:flex-row items-center justify-center lg:justify-start lg:pl-8 lg:gap-8 rounded-3xl transition-all duration-300 ${isCardDragging ? "bg-emerald-950/20 border-2 border-dashed border-emerald-500/40 ring-4 ring-emerald-500/10" : "bg-transparent border-2 border-transparent"}`}
      >
        {isCardDragging && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-30 backdrop-blur-[1px]">
            <span className="text-2xl sm:text-4xl font-black uppercase tracking-widest text-emerald-500/40 animate-pulse drop-shadow-2xl">
              {gameI18n.drop_card}
            </span>
          </div>
        )}

        <div className="absolute inset-2 sm:inset-4 rounded-full border border-zinc-800/20 pointer-events-none flex flex-col items-center justify-center z-0">
          <Image
            src="/wizard_logo.svg"
            alt={gameI18n.wizard_logo}
            width={180}
            height={75}
            className="opacity-5 grayscale"
          />
        </div>

        {/* Trump In Table (shared TrumpArea SVG ring medallion) */}
        {!isGameEnded && (
          <div className="z-10 lg:scale-110 lg:shrink-0 lg:ml-4">
            <TrumpArea
              trump={gameState.trump}
              effectiveTrumpColor={gameState.effectiveTrumpColor}
              canChooseColor={isMyTurn && canChooseTrump}
              disabled={isSubmitting}
              onChooseColor={(color) => {
                setSelectedColor(color);
                handleChooseTrump(color);
              }}
            />
          </div>
        )}

        <div className="absolute inset-0 lg:static lg:inset-auto lg:flex-1 lg:w-auto flex items-center justify-center lg:flex-row lg:flex-wrap lg:gap-6 pointer-events-none z-20">
          {(() => {
            const tableSource = revealedTrick
              ? revealedTrick.entries
              : gameState.table;
            const hasWizardOnTable = tableSource.some(
              (entry) => entry.card.type === "Wizard",
            );
            const followingCardEntry = hasWizardOnTable
              ? undefined
              : tableSource.find((entry) => entry.card.type === "Standard");
            return tableSource.map((played) => {
              const playerIndex = orderedPlayers.findIndex(
                (p) => p.id === played.playerId,
              );
              if (playerIndex === -1) return null;
              const player = orderedPlayers[playerIndex];

              const isMe = player.id === playerId;
              const isTrickStarter = player.id === trickStarterId;
              const isWinning = revealedTrick
                ? player.id === revealedTrick.winnerId
                : Boolean(
                    gameState.winningCard &&
                    cardEquals(played.card, gameState.winningCard),
                  );
              const neonColor: CardColor | null =
                followingCardEntry !== undefined &&
                played.playerId === followingCardEntry.playerId &&
                played.card.type === "Standard"
                  ? played.card.color
                  : null;

              const total = orderedPlayers.length;
              const angleDeg = (playerIndex * 360) / total;
              return (
                <div
                  key={player.id}
                  className="absolute lg:relative lg:transform-none! flex flex-col items-center pointer-events-auto"
                  style={{
                    transform: `rotate(${angleDeg}deg) translateY(clamp(105px, min(30vw, 28cqmin), 260px)) rotate(-${angleDeg}deg)`,
                  }}
                >
                  <div
                    className={`flex flex-col items-center animate-in fade-in zoom-in-90 duration-300 ${
                      isMe
                        ? "slide-in-from-bottom-6 lg:slide-in-from-top-6"
                        : "slide-in-from-top-6"
                    }`}
                  >
                    <TablePlayedCard
                      card={played.card}
                      player={player}
                      playerName={player.name}
                      isMe={isMe}
                      isWinning={isWinning}
                      isTrickStarter={isTrickStarter}
                      neonColor={neonColor}
                    />
                  </div>
                </div>
              );
            });
          })()}
        </div>
      </div>

      {/* PLAYER HAND & HINT BUTTON */}
      <div
        className={`w-full relative z-20 pb-4 flex justify-center items-end transition-all duration-500 ${(!canPlay && !canBid) || !!revealedTrick || isDisconnecting ? "translate-y-24 sm:translate-y-32 lg:translate-y-42" : "translate-y-0 opacity-100"}`}
      >
        {/* MOBILE CHAT BUBBLE SLOT + REVEALED TRICK, DISCONNECT BANNER & BIDDING CHIPS (ABOVE HAND) */}
        <div
          className={`pointer-events-none absolute bottom-full left-0 w-full flex flex-col items-center gap-2.5 z-40 transition-all duration-500 ${gameState.hand.length === 0 && !canPlay && !canBid ? "pb-9" : "pb-2"}`}
        >
          <div
            ref={setMobileBubbleSlot}
            className="pointer-events-none mb-1 w-full max-w-sm px-1 sm:hidden"
          />
          <div
            className={`w-full flex justify-center flex-col items-center gap-1.5 transition-all duration-500 ${!canPlay && !canBid && !revealedTrick && !isDisconnecting ? "opacity-0 pointer-events-none" : "opacity-100 pointer-events-auto"}`}
          >
            {isDisconnecting && (
              <DisconnectOverlay
                key={`${lobbyId}-${offlineNames}`}
                timerSeconds={disconnectTimerSeconds}
                offlineNames={offlineNames}
                isWorking={isPausing}
                onBackToLobby={() => void handleBackToLobby()}
              />
            )}
            {revealedTrick ? (
              <motion.div
                initial={{ opacity: 0, y: 16, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ type: "spring", stiffness: 380, damping: 28 }}
                className="w-full flex justify-center"
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={dismissRevealedTrick}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ")
                      dismissRevealedTrick();
                  }}
                  title={gameI18n.dismiss_trick_tooltip}
                  className="flex items-center gap-2.5 rounded-full border border-amber-400/60 bg-zinc-950/95 pl-2 pr-4 py-1.5 shadow-[0_0_28px_rgba(251,191,36,0.18)] backdrop-blur-md cursor-pointer hover:border-amber-300/80 transition-all select-none"
                >
                  {(() => {
                    const wId = revealedTrick.winnerId;
                    const winner = orderedPlayers.find((x) => x.id === wId);
                    const winnerName =
                      winner?.name ?? playersMap.get(wId)?.name ?? `P${wId}`;
                    const winnerIsBot = winner ? isBotPlayer(winner) : false;
                    const winnerTone: BotTone | undefined = winnerIsBot
                      ? ((winner?.botTone as BotTone | undefined) ?? "Friendly")
                      : undefined;
                    const rBid = revealedTrick.bids[wId];
                    const rTrick = revealedTrick.tricksSnapshot[wId] ?? 0;
                    const hasBid = rBid !== undefined && rBid !== null;

                    return (
                      <>
                        <CountdownRing
                          key={revealedTrick.id}
                          durationSeconds={TRICK_REVEAL_SECONDS}
                          colorClass="stroke-amber-400"
                          size={42}
                        >
                          {winner && (
                            <PlayerAvatar
                              playerId={winner.id}
                              name={winner.name}
                              isBot={winnerIsBot}
                              botDifficulty={winner.difficulty}
                              botTone={winnerTone}
                              isMe={winner.id === playerId}
                              isOnline={winner.isOnline ?? true}
                              showDot={false}
                              interactive={false}
                              compact={true}
                              className="h-8 w-8"
                            />
                          )}
                        </CountdownRing>

                        <div className="flex flex-col min-w-0">
                          <span className="text-xs sm:text-sm font-black tracking-wide text-white flex items-center gap-1 whitespace-nowrap">
                            <Trophy className="size-3.5 text-amber-400 shrink-0" />
                            <span className="truncate max-w-28 sm:max-w-44">
                              {winnerName}
                            </span>
                          </span>
                          <div className="flex items-center font-mono text-[11px] sm:text-xs font-black whitespace-nowrap">
                            {!hasBid ? (
                              <span className="text-zinc-600">-/-</span>
                            ) : rTrick === rBid ? (
                              <span className="text-emerald-400 flex items-center gap-0.5">
                                {rTrick}/{rBid}
                                <Check className="size-3" strokeWidth={3} />
                              </span>
                            ) : rTrick > rBid ? (
                              <span className="text-rose-400 flex items-center gap-0.5">
                                {rTrick}/{rBid}
                                <X className="size-3" strokeWidth={3} />
                              </span>
                            ) : (
                              <span>
                                <span className="text-zinc-300">{rTrick}</span>
                                <span className="text-zinc-600">/</span>
                                <span className="text-amber-400">{rBid}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </motion.div>
            ) : (
              !isDisconnecting &&
              isMyTurn &&
              canBid && (
                <div className="w-full sm:max-w-xl animate-in slide-in-from-bottom-4 flex flex-col gap-1.5">
                  <div className="flex flex-col gap-1.5 sm:gap-2 items-center px-1 pb-1 w-full max-w-sm sm:max-w-xl mx-auto">
                    {(() => {
                      const total = gameState.round + 1;
                      const sizeClass = "w-10 h-10 text-base";
                      const rowsCount = total > 14 ? 3 : total > 7 ? 2 : 1;
                      const rows = [];
                      let remaining = total;
                      let startIndex = 0;
                      for (let r = rowsCount; r > 0; r--) {
                        const rowSize = Math.ceil(remaining / r);
                        rows.push(
                          Array.from(
                            { length: rowSize },
                            (_, idx) => startIndex + idx,
                          ),
                        );
                        remaining -= rowSize;
                        startIndex += rowSize;
                      }

                      return rows.map((row, rowIdx) => (
                        <div
                          key={rowIdx}
                          className="flex gap-1.5 sm:gap-2 justify-center"
                        >
                          {row.map((i) => {
                            const isForbidden =
                              forbiddenBid !== null &&
                              forbiddenBid !== undefined &&
                              i === forbiddenBid;
                            const isHinted = hintedBid === i;
                            const isSelected = bidInput === i;
                            return (
                              <button
                                type="button"
                                key={i}
                                disabled={isSubmitting || isForbidden}
                                onClick={() => {
                                  if (isSelected) {
                                    handlePlaceBid(i);
                                  } else {
                                    setBidInput(i);
                                  }
                                }}
                                className={`relative flex items-center justify-center rounded-full font-black transition-all active:scale-90 border-2 ${sizeClass} ${
                                  isForbidden
                                    ? "opacity-30 bg-zinc-900 border-rose-900 text-rose-500 cursor-not-allowed"
                                    : isSelected
                                      ? isHinted
                                        ? "bg-white text-black border-transparent scale-110 z-10"
                                        : "bg-white text-black border-white shadow-lg shadow-white/20 scale-110 z-10"
                                      : isHinted
                                        ? "bg-zinc-950/95 text-white border-transparent hover:bg-zinc-900"
                                        : "bg-zinc-800 text-zinc-300 border-zinc-600 hover:bg-zinc-700 hover:text-white"
                                }`}
                              >
                                {isHinted && (
                                  <span
                                    aria-hidden="true"
                                    style={{
                                      WebkitMask:
                                        "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
                                      WebkitMaskComposite: "xor",
                                      maskComposite: "exclude",
                                    }}
                                    className="pointer-events-none absolute -inset-[2px] rounded-full p-[2.5px] bg-[conic-gradient(from_180deg,#4285F4,#34A853,#FBBC05,#EA4335,#4285F4)]"
                                  />
                                )}
                                {i}
                                {isHinted && (
                                  <span className="absolute -top-1.5 -right-1.5 z-10 grid size-5 place-items-center rounded-full bg-[conic-gradient(from_180deg,#4285F4,#34A853,#FBBC05,#EA4335,#4285F4)] p-[1.5px] shadow-[0_0_10px_rgba(66,133,244,0.75)]">
                                    <span className="grid size-full place-items-center rounded-full bg-zinc-950 text-white">
                                      <Sparkles className="size-3" />
                                    </span>
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      ));
                    })()}
                  </div>
                </div>
              )
            )}
          </div>
        </div>

        {/* HINT MEDALLION BUTTON */}
        {canRequestHint && (
          <div className="fixed left-4 sm:left-6 bottom-[calc(1rem+env(safe-area-inset-bottom))] sm:bottom-6 z-50 flex flex-col items-start gap-1.5">
            {hintError && (
              <div className="text-[10px] font-semibold text-sky-200 bg-zinc-950/95 border border-sky-400/60 rounded-full px-3 py-1 shadow-lg backdrop-blur-md">
                {hintError}
              </div>
            )}
            <motion.button
              type="button"
              disabled={isSubmitting || isHintLoading}
              onClick={() => void requestHint()}
              title={gameI18n.hint}
              aria-label={gameI18n.hint}
              whileHover={{ scale: 1.07 }}
              whileTap={{ scale: 0.92 }}
              className="relative grid size-12 sm:size-13 place-items-center rounded-full bg-[conic-gradient(from_180deg,#4285F4,#34A853,#FBBC05,#EA4335,#4285F4)] p-[2px] shadow-[0_0_24px_rgba(66,133,244,0.45)] cursor-pointer transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <motion.svg
                viewBox="0 0 48 48"
                animate={{ rotate: 360 }}
                transition={{
                  duration: isHintLoading ? 1.4 : 18,
                  repeat: Infinity,
                  ease: "linear",
                }}
                className="absolute -inset-1.5 size-[calc(100%+12px)] pointer-events-none"
              >
                <defs>
                  <linearGradient
                    id="geminiHintRing"
                    x1="0%"
                    y1="100%"
                    x2="100%"
                    y2="0%"
                  >
                    <stop offset="0%" stopColor="#4285F4" />
                    <stop offset="33%" stopColor="#34A853" />
                    <stop offset="66%" stopColor="#FBBC05" />
                    <stop offset="100%" stopColor="#EA4335" />
                  </linearGradient>
                </defs>
                <circle
                  cx="24"
                  cy="24"
                  r="22"
                  fill="none"
                  stroke="url(#geminiHintRing)"
                  strokeWidth="1.75"
                  strokeDasharray="6 6"
                  opacity="0.9"
                />
              </motion.svg>
              <span className="grid size-full place-items-center rounded-full bg-zinc-950/92 backdrop-blur-md text-white transition-colors">
                <Sparkles
                  className={`size-5 sm:size-5.5 ${isHintLoading ? "animate-pulse" : ""}`}
                />
              </span>
            </motion.button>
          </div>
        )}

        <PlayerHand
          hand={gameState.hand}
          selectedCard={selectedCard}
          canPlay={canPlay}
          isSubmitting={isSubmitting}
          isCardPlayable={isCardPlayable}
          onSelectCard={setSelectedCard}
          hintedCard={hintedCard}
          dropZoneRef={tableRef}
          onDropCard={handleDropCard}
          onDragStateChange={setIsCardDragging}
        />
      </div>

      {/* MODALS */}
      {showScoreboard && (
        <div
          className="fixed inset-0 z-100 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 animate-in fade-in duration-200"
          onClick={() => setShowScoreboard(false)}
        >
          <div className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <GameScoreboard
              players={lobby?.players}
              scoreboard={gameState.scoreboard}
              playersMap={playersMap}
              myPlayerId={playerId}
              initialSelectedPlayerId={scoreboardPlayer}
              onClose={() => setShowScoreboard(false)}
            />
          </div>
        </div>
      )}

      {/* PHONE LANDSCAPE WARNING */}
      <div className="hidden [@media(max-height:500px)_and_(orientation:landscape)]:flex fixed inset-0 z-9999 bg-zinc-950 flex-col items-center justify-center p-6 text-center">
        <AlertTriangle className="size-16 text-amber-500 mb-6 animate-pulse" />
        <h2 className="text-xl sm:text-2xl font-black text-white mb-2 uppercase tracking-widest">
          {gameI18n.rotate_device}
        </h2>
        <p className="text-sm text-zinc-400 max-w-xs mx-auto">
          {gameI18n.rotate_device_desc}
        </p>
      </div>
    </div>
  );
}
