"use client";

import { Badge } from "@/ui/components/badge";
import { Button } from "@/ui/components/button";
import { BotDifficultyIcon } from "@/ui/components/player-avatar";
import { Users, UserPlus, Plus, X } from "lucide-react";
import { PlayerCard } from "@/features/lobby/components/PlayerCard";
import { isBotPlayer, isPlayerOnline } from "@/features/lobby-session/presence";
import { EmptySlotProps, PlayerListProps } from "../types";
import { t } from "@/ui/i18n/core";
const lobbyI18n = t("lobby");

export function PlayerList({
  players,
  maxPlayers,
  currentUserId,
  connectedPlayerIds,
  activeBotSlot,
  isAddingBot,
  removingBotId,
  canManagePlayers,
  onSelectBotSlot,
  onAddBot,
  onRemoveBot,
}: PlayerListProps) {
  const emptySlotsCount = canManagePlayers
    ? Math.max(0, maxPlayers - players.length)
    : 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between px-1">
        <span className="flex items-center gap-2 text-lg font-semibold text-white">
          <Users className="w-5 h-5 text-zinc-400" />
          {lobbyI18n.playersCard.title}
        </span>
        <Badge
          variant="secondary"
          className="bg-zinc-800 text-zinc-300 border border-zinc-700"
        >
          {players.length} / {maxPlayers}
        </Badge>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        {players.map((player) => {
          const isMe = currentUserId !== null && player.id === currentUserId;
          const isBot = isBotPlayer(player);
          const isOnline = isPlayerOnline(player, connectedPlayerIds);

          return (
            <PlayerCard
              key={player.id}
              player={player}
              isMe={isMe}
              isBot={isBot}
              isOnline={isOnline}
              isRemoving={removingBotId === player.id}
              canRemove={canManagePlayers}
              onRemoveBot={onRemoveBot}
            />
          );
        })}

        {Array.from({ length: emptySlotsCount }).map((_, index) => (
          <EmptySlot
            key={`empty-${index}`}
            isSelecting={activeBotSlot === index}
            isAddingBot={isAddingBot}
            onOpenSelect={() => onSelectBotSlot(index)}
            onCloseSelect={() => onSelectBotSlot(null)}
            onAddBot={async (difficulty) => {
              await onAddBot(difficulty);
              onSelectBotSlot(null);
            }}
          />
        ))}
      </div>
    </div>
  );
}

function EmptySlot({
  isSelecting,
  isAddingBot,
  onOpenSelect,
  onCloseSelect,
  onAddBot,
}: EmptySlotProps) {
  if (isSelecting) {
    return (
      <div className="min-h-17 flex flex-col xl:flex-row xl:items-center xl:justify-between p-2.5 gap-2 rounded-xl border border-dashed border-cyan-800/80 bg-zinc-950/50 text-zinc-300 text-xs font-medium min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-cyan-400 pl-1 shrink-0">
            {lobbyI18n.botSelection.label}
          </span>
          <Button
            size="icon"
            variant="ghost"
            disabled={isAddingBot}
            className="xl:hidden h-6 w-6 shrink-0"
            onClick={onCloseSelect}
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
        <div className="flex items-center gap-1.5 min-w-0">
          <Button
            size="sm"
            variant="outline"
            disabled={isAddingBot}
            className="h-8 gap-1 px-2 flex-1 xl:flex-initial min-w-0 truncate border-zinc-700 bg-zinc-800 text-xs"
            onClick={() => onAddBot("Dumb")}
          >
            <BotDifficultyIcon
              difficulty="Dumb"
              className="size-3.5 shrink-0"
            />
            <span className="truncate">{lobbyI18n.botSelection.easy}</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={isAddingBot}
            className="h-8 gap-1 px-2 flex-1 xl:flex-initial min-w-0 truncate border-zinc-700 bg-zinc-800 text-xs"
            onClick={() => onAddBot("Hard")}
          >
            <BotDifficultyIcon
              difficulty="Hard"
              className="size-3.5 shrink-0"
            />
            <span className="truncate">{lobbyI18n.botSelection.normal}</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={isAddingBot}
            className="h-8 gap-1 px-2 flex-1 xl:flex-initial min-w-0 truncate border-cyan-800/70 bg-cyan-950/40 text-cyan-200 text-xs"
            onClick={() => onAddBot("Impossible")}
          >
            <BotDifficultyIcon
              difficulty="Impossible"
              className="size-3.5 shrink-0"
            />
            <span className="truncate">
              {lobbyI18n.botSelection.impossible}
            </span>
          </Button>
          <Button
            size="icon"
            variant="ghost"
            disabled={isAddingBot}
            className="hidden xl:inline-flex h-8 w-8 shrink-0"
            onClick={onCloseSelect}
          >
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-17 flex items-center justify-between p-3.5 rounded-xl border border-dashed border-zinc-800 bg-zinc-950/30 text-zinc-500 text-sm font-medium">
      <div className="flex items-center gap-2">
        <UserPlus className="w-4 h-4 opacity-50" />
        <span>{lobbyI18n.waitingSlot.waiting}</span>
      </div>
      <Button
        size="sm"
        variant="ghost"
        disabled={isAddingBot}
        className="h-7 gap-1 px-2 border border-zinc-800 hover:border-cyan-500/50 bg-zinc-900 hover:bg-cyan-950/40 text-zinc-400 hover:text-cyan-300 text-xs transition-colors"
        onClick={onOpenSelect}
      >
        <Plus className="w-3.5 h-3.5" /> {lobbyI18n.waitingSlot.addBotButton}
      </Button>
    </div>
  );
}
