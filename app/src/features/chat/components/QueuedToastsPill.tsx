"use client";

import { ChevronDown } from "lucide-react";
import { t } from "@/ui/i18n/core";
import { PlayerAvatar } from "@/ui/components/player-avatar";
import type { LobbyPlayer } from "@/features/lobby-session/types";
import { openToastChannel, resolveSenderMeta } from "../model/format";
import type { ChatToast } from "../model/types";

const chatI18n = t("chat");

interface QueuedToastsPillProps {
  queuedToasts: readonly ChatToast[];
  totalToasts: number;
  isClearingAll: boolean;
  playersById: ReadonlyMap<number, LobbyPlayer>;
}

export function QueuedToastsPill({
  queuedToasts,
  totalToasts,
  isClearingAll,
  playersById,
}: QueuedToastsPillProps) {
  if (isClearingAll) {
    return (
      <div className="pointer-events-none inline-flex translate-y-1.5 items-center gap-1 self-end rounded-full border border-rose-400/40 bg-zinc-950/95 px-2.5 py-1 text-[11px] font-semibold text-rose-200 shadow-lg backdrop-blur-xl transition-all duration-150">
        <ChevronDown className="size-3" />
        <span>
          {chatI18n.closeAll} ({totalToasts})
        </span>
      </div>
    );
  }

  if (queuedToasts.length === 0) return null;

  const previewQueued = queuedToasts.slice(0, 3);

  return (
    <button
      type="button"
      onClick={() => {
        const first = queuedToasts[0];
        const player = playersById.get(first.item.playerId);
        const { isBot } = resolveSenderMeta(
          first.item,
          player,
          chatI18n.fallbackPlayer,
        );
        openToastChannel(first, isBot);
      }}
      className="pointer-events-auto inline-flex cursor-pointer items-center gap-1.5 self-end rounded-full border border-white/12 bg-zinc-950/90 px-2.5 py-1 text-[11px] font-medium text-zinc-300 shadow-lg backdrop-blur-xl transition hover:bg-zinc-900"
    >
      <span className="flex -space-x-1.5">
        {previewQueued.map((queued) => {
          const player = playersById.get(queued.item.playerId);
          const { showBotAvatar, resolvedTone, playerName } = resolveSenderMeta(
            queued.item,
            player,
            chatI18n.fallbackPlayer,
          );

          return (
            <PlayerAvatar
              key={queued.id}
              playerId={queued.item.playerId}
              name={playerName}
              isBot={showBotAvatar}
              botDifficulty={player?.difficulty}
              botTone={showBotAvatar ? resolvedTone : undefined}
              compact
              interactive={false}
              className="size-5 ring-2 ring-zinc-950"
            />
          );
        })}
      </span>
      <span>+{queuedToasts.length}</span>
    </button>
  );
}
