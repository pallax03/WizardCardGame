"use client";

import { useMemo, useRef, useState } from "react";
import { LockKeyhole, X } from "lucide-react";
import { motion } from "motion/react";
import { t } from "@/ui/i18n/core";
import { Badge } from "@/ui/components/badge";
import { Bubble, BubbleContent } from "@/ui/components/bubble";
import { PlayerAvatar } from "@/ui/components/player-avatar";
import type { LobbyPlayer } from "@/features/lobby-session/types";
import { cn } from "@/lib/utils";
import {
  classifySwipeDismiss,
  openToastChannel,
  renderMessageText,
  resolveSenderMeta,
  resolveToastDurationMs,
} from "../model/format";
import { DM_BADGE_CLASS, getMessageTheme } from "../model/theme";
import type { ChatToast } from "../model/types";
import { useToastCountdown } from "../model/useToastCountdown";
import { chatStore } from "../store";

const chatI18n = t("chat");
const lobbyI18n = t("lobby");

interface BubbleToastCardProps {
  toast: ChatToast;
  player?: LobbyPlayer;
  translations: Record<string, string>;
  totalToasts: number;
  clearingAll: boolean;
  onClearAllPreview: (active: boolean) => void;
}

export function BubbleToastCard({
  toast,
  player,
  translations,
  totalToasts,
  clearingAll,
  onClearAllPreview,
}: BubbleToastCardProps) {
  const { item } = toast;
  const [paused, setPaused] = useState(false);
  const [isDraggingSelf, setIsDraggingSelf] = useState(false);
  const didDragRef = useRef(false);
  const clearPreviewRef = useRef(false);

  const { isBotMsg, isBot, showBotAvatar, resolvedTone, playerName } =
    resolveSenderMeta(item, player, chatI18n.fallbackPlayer);
  const isPrivate = item.destinationId !== undefined;

  const renderedText = renderMessageText(item, translations);
  const durationMs = useMemo(
    () => resolveToastDurationMs(renderedText),
    [renderedText],
  );

  useToastCountdown(durationMs, paused, () => {
    chatStore.getState().expireToast(toast.id);
  });

  const theme = getMessageTheme({
    isBot: isBotMsg,
    isMe: false,
    isPrivate,
    tone: resolvedTone,
  });

  const handleOpenChannel = () => {
    if (didDragRef.current) return;
    openToastChannel(toast, isBot);
  };

  return (
    <motion.div
      layout
      drag
      dragConstraints={{ top: 0, left: 0, right: 0, bottom: 0 }}
      dragElastic={{ top: 0.08, left: 0.75, right: 0.75, bottom: 0.75 }}
      dragSnapToOrigin
      style={{ touchAction: "none" }}
      initial={{ opacity: 0, x: 20, scale: 0.96 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{
        opacity: 0,
        y: 12,
        scale: 0.94,
        transition: { duration: 0.18 },
      }}
      transition={{ type: "spring", stiffness: 420, damping: 32 }}
      onDragStart={() => {
        didDragRef.current = true;
        setIsDraggingSelf(true);
        setPaused(true);
      }}
      onDrag={(_, info) => {
        const isDownIntent =
          totalToasts > 1 &&
          info.offset.y > 24 &&
          info.offset.y > Math.abs(info.offset.x);
        if (clearPreviewRef.current !== isDownIntent) {
          clearPreviewRef.current = isDownIntent;
          onClearAllPreview(isDownIntent);
        }
      }}
      onDragEnd={(_, info) => {
        setIsDraggingSelf(false);
        if (clearPreviewRef.current) {
          clearPreviewRef.current = false;
          onClearAllPreview(false);
        }

        const action = classifySwipeDismiss(info.offset, info.velocity);
        if (action === "all") {
          chatStore.getState().clearToasts();
          return;
        }
        if (action === "one") {
          chatStore.getState().dismissToast(toast.id);
          return;
        }

        setPaused(false);
        window.setTimeout(() => {
          didDragRef.current = false;
        }, 0);
      }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onClick={handleOpenChannel}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleOpenChannel();
        }
      }}
      className={cn(
        "pointer-events-auto w-full cursor-pointer select-none rounded-3xl outline-none transition-all duration-150 focus-visible:ring-2 focus-visible:ring-sky-400",
        clearingAll && !isDraggingSelf && "translate-y-1.5 opacity-55",
      )}
    >
      <Bubble variant="secondary" className="w-full max-w-full">
        <BubbleContent
          className={cn(
            "relative overflow-hidden px-2.5 py-1.5 backdrop-blur-xl transition-transform active:scale-[0.98] sm:px-3 sm:py-2",
            theme.overlayBubbleClass,
          )}
        >
          <div className="flex items-start gap-2 sm:gap-2.5">
            <PlayerAvatar
              playerId={item.playerId}
              name={playerName}
              isBot={showBotAvatar}
              botDifficulty={player?.difficulty}
              botTone={showBotAvatar ? resolvedTone : undefined}
              compact
              interactive={false}
              className="mt-0.5 size-7 sm:size-8"
            />
            <div className="min-w-0 flex-1">
              <div className="mb-0.5 flex flex-wrap items-center gap-1.5 pr-5 text-[11px] font-semibold">
                <span className="truncate text-white">{playerName}</span>
                {isBotMsg && (
                  <Badge
                    variant="secondary"
                    className="h-4 bg-white/8 px-1.5 text-[9px] font-semibold text-zinc-300"
                  >
                    {lobbyI18n.botTone[resolvedTone]}
                  </Badge>
                )}
                {isPrivate && (
                  <Badge variant="secondary" className={DM_BADGE_CLASS}>
                    <LockKeyhole className="size-2.5!" />
                    {chatI18n.privateBadge}
                  </Badge>
                )}
              </div>
              <p className="line-clamp-2 text-xs leading-snug sm:text-sm">
                {renderedText}
              </p>
            </div>
            <button
              type="button"
              aria-label={totalToasts > 1 ? chatI18n.closeAll : chatI18n.close}
              title={totalToasts > 1 ? chatI18n.closeAll : chatI18n.close}
              onClick={(e) => {
                e.stopPropagation();
                chatStore.getState().clearToasts();
              }}
              className="absolute top-2 right-2 grid size-6 cursor-pointer place-items-center rounded-full text-zinc-400 transition hover:bg-white/10 hover:text-white"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {totalToasts > 1 && (
            <div
              aria-hidden="true"
              className="mx-auto mt-1 h-0.5 w-8 rounded-full bg-white/20"
            />
          )}

          {!paused && (
            <motion.div
              initial={{ scaleX: 1 }}
              animate={{ scaleX: 0 }}
              transition={{ duration: durationMs / 1000, ease: "linear" }}
              className={cn(
                "absolute inset-x-0 bottom-0 h-0.5 origin-left opacity-80",
                theme.progressBarClass,
              )}
            />
          )}
        </BubbleContent>
      </Bubble>
    </motion.div>
  );
}
