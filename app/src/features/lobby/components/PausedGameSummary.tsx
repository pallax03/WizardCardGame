"use client";

import { useMemo, useState } from "react";
import { Card, CardContent } from "@/ui/components/card";
import { GameCardView } from "@/features/game/components/GameCardView";
import { GamePlayerCard } from "@/features/game/components/GamePlayerCard";
import { TablePlayedCard } from "@/features/game/components/TablePlayedCard";
import { TrumpArea } from "@/features/game/components/TrumpArea";
import { GameScoreboard } from "@/features/game/components/GameScoreboard";
import {
  cardEquals,
  resolveTrickStarterId,
} from "@/features/game/state/gameReducer";
import type { CardColor, GameBoardState } from "@/features/game/types";
import type { LobbyPlayer } from "@/features/lobby-session/types";
import { isPlayerOnline } from "@/features/lobby-session/presence";
import { Pause } from "lucide-react";
import { t } from "@/ui/i18n/core";
import { cn } from "@/lib/utils";

const lobbyI18n = t("lobby");

interface PausedGameSummaryProps {
  board: GameBoardState | null;
  isLoading: boolean;
  loadFailed: boolean;
  playerId: number | null;
  players: LobbyPlayer[];
  connectedPlayerIds?: number[];
}

function phaseLabel(status: GameBoardState["status"]): string {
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

export function PausedGameSummary({
  board,
  isLoading,
  loadFailed,
  playerId,
  players,
  connectedPlayerIds = [],
}: PausedGameSummaryProps) {
  const [scoreboardPlayerId, setScoreboardPlayerId] = useState<number | null>(
    null,
  );

  const playersMap = useMemo(() => {
    const map = new Map<number, { name: string; isOnline?: boolean }>();
    for (const p of players) {
      map.set(p.id, {
        name: p.name,
        isOnline: isPlayerOnline(p, connectedPlayerIds),
      });
    }
    return map;
  }, [players, connectedPlayerIds]);

  const sortedRanks = useMemo(() => {
    if (!board?.scoreboard) return new Map<number, number>();
    const scores = players.map((p) => ({
      id: p.id,
      score: board.scoreboard?.[String(p.id)]?.at(-1)?.score ?? 0,
    }));
    if (scores.every((s) => s.score === 0)) return new Map<number, number>();
    const sorted = [...scores].sort((a, b) => b.score - a.score);
    return new Map(
      scores.map((s) => [
        s.id,
        sorted.findIndex((item) => item.score === s.score) + 1,
      ]),
    );
  }, [board, players]);

  if (isLoading) {
    return (
      <Card className="surface-card text-zinc-100">
        <CardContent className="py-5">
          <p className="text-center text-sm text-slate-400 animate-pulse">
            {lobbyI18n.pausedSummary.loading}
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!board || loadFailed) {
    if (loadFailed) {
      return (
        <Card className="surface-card text-zinc-100">
          <CardContent className="py-4">
            <p className="text-center text-xs text-zinc-500">
              {lobbyI18n.pausedSummary.unavailable}
            </p>
          </CardContent>
        </Card>
      );
    }
    return null;
  }

  const isEnded = board.status === "GAME_ENDED";
  const turnId = board.currentTurn.playerId;
  const trickStarterId = resolveTrickStarterId({
    status: board.status,
    round: board.round,
    table: board.table,
    currentTurnPlayerId: board.currentTurn.playerId,
    lastTrickWinnerId: board.lastTrick?.winnerId ?? null,
    revealedTrickEntries: null,
    players,
  });
  const totalPlayersCount = players.length;
  const maxRound =
    totalPlayersCount > 0 ? Math.floor(60 / totalPlayersCount) : 0;

  const hasWizardOnTable = board.table.some(
    (entry) => entry.card.type === "Wizard",
  );
  const followingCardEntry = hasWizardOnTable
    ? undefined
    : board.table.find((entry) => entry.card.type === "Standard");

  return (
    <div className="flex flex-col gap-5">
      {/* Header with primary white Pause icon and '-' separator */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2.5">
          {!isEnded && (
            <span className="inline-flex items-center justify-center size-9 rounded-full border border-zinc-700 bg-zinc-800/80 text-white shrink-0">
              <Pause className="size-4.5" />
            </span>
          )}
          <span className="text-base sm:text-lg font-extrabold text-white">
            {lobbyI18n.pausedSummary.round(board.round, maxRound || undefined)}{" "}
            - {phaseLabel(board.status)}
          </span>
        </div>
      </div>

      {/* All players together in exact turn order (reusing GamePlayerCard) */}
      <div
        className={cn(
          "grid gap-2.5",
          players.length <= 3
            ? "grid-cols-1 sm:grid-cols-3"
            : players.length === 4
              ? "grid-cols-2 lg:grid-cols-4"
              : "grid-cols-2 md:grid-cols-3",
        )}
      >
        {players.map((player) => {
          const isMe = playerId !== null && player.id === playerId;
          const points =
            board.scoreboard?.[String(player.id)]?.at(-1)?.score ?? 0;

          return (
            <GamePlayerCard
              key={player.id}
              player={{
                ...player,
                isOnline: isPlayerOnline(player, connectedPlayerIds),
              }}
              isMe={isMe}
              isCurrentTurn={turnId === player.id && !isEnded}
              isTrickStarter={player.id === trickStarterId && !isEnded}
              rank={sortedRanks.get(player.id)}
              bid={board.bids[player.id]}
              tricks={board.tricksWon[player.id] ?? 0}
              score={points}
              onClick={() => setScoreboardPlayerId(player.id)}
            />
          );
        })}
      </div>

      {/* Center Table: Trump + Cards currently on table (reusing TablePlayedCard) */}
      {!isEnded && (
        <div className="flex flex-col gap-2">
          <span className="px-1 text-base sm:text-lg font-extrabold text-white">
            {lobbyI18n.pausedSummary.table}
          </span>
          <div className="rounded-3xl border border-zinc-700/70 bg-[radial-gradient(ellipse_at_center,rgba(39,39,42,0.7),rgba(9,9,11,0.9))] px-5 py-6 sm:px-7 sm:py-7 shadow-inner flex flex-col sm:flex-row items-center justify-center gap-6 sm:gap-8">
            <div className="flex items-center justify-center shrink-0 p-2">
              <TrumpArea
                trump={board.trump}
                effectiveTrumpColor={board.effectiveTrumpColor}
              />
            </div>

            {board.table.length > 0 && (
              <>
                <div className="h-px w-full sm:h-28 sm:w-px bg-zinc-700/60 shrink-0" />
                <div className="flex flex-1 min-w-0 items-center justify-center gap-x-5 gap-y-4 flex-wrap px-2 py-1">
                  {board.table.map((entry, idx) => {
                    const isWinning = Boolean(
                      board.winningCard &&
                      cardEquals(entry.card, board.winningCard),
                    );
                    const neonColor: CardColor | null =
                      followingCardEntry !== undefined &&
                      entry.playerId === followingCardEntry.playerId &&
                      entry.card.type === "Standard"
                        ? entry.card.color
                        : null;

                    return (
                      <TablePlayedCard
                        key={`${entry.playerId}-${idx}`}
                        card={entry.card}
                        player={players.find((p) => p.id === entry.playerId)}
                        playerName={
                          playersMap.get(entry.playerId)?.name ??
                          `P${entry.playerId}`
                        }
                        isMe={playerId !== null && entry.playerId === playerId}
                        isWinning={isWinning}
                        isTrickStarter={entry.playerId === trickStarterId}
                        neonColor={neonColor}
                      />
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Your Hand directly visible */}
      {board.hand.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="px-1 text-base sm:text-lg font-extrabold text-white">
            {lobbyI18n.pausedSummary.yourHand(board.hand.length)}
          </span>
          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 p-3.5 flex items-center justify-center">
            <div className="flex items-center justify-center gap-2 overflow-x-auto max-w-full pb-1">
              {board.hand.map((card, index) => (
                <div key={index} className="shrink-0">
                  <GameCardView card={card} size="sm" isClickable={false} />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Scoreboard Modal */}
      {scoreboardPlayerId !== null && board.scoreboard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => setScoreboardPlayerId(null)}
        >
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <GameScoreboard
              scoreboard={board.scoreboard}
              playersMap={playersMap}
              players={players as unknown as Record<string, unknown>[]}
              myPlayerId={playerId}
              initialSelectedPlayerId={scoreboardPlayerId}
              onClose={() => setScoreboardPlayerId(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
