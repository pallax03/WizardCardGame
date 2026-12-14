"use client";

import { Check, LockKeyhole } from "lucide-react";
import { motion } from "motion/react";
import type { BotMessage, BotTone, ChatMessage } from "@wizard/protocol";
import { t } from "@/ui/i18n/core";
import { Badge } from "@/ui/components/badge";
import { Bubble, BubbleContent } from "@/ui/components/bubble";
import { PlayerAvatar } from "@/ui/components/player-avatar";
import { formatBotDifficulty } from "@/features/lobby-session/presence";
import { cn } from "@/lib/utils";
import { formatMessageTime, renderMessageText } from "../model/format";
import { isBotMessage } from "../model/selectors";
import { DM_BADGE_CLASS, getMessageTheme } from "../model/theme";

const chatI18n = t("chat");
const lobbyI18n = t("lobby");

export interface PlayerChatMeta {
  isBot: boolean;
  isAfkReplacement: boolean;
  difficulty?: string | null;
  botTone?: BotTone;
}

interface ChatMessageRowProps {
  message: ChatMessage | BotMessage;
  playerId: number;
  isGrouped: boolean;
  playersMap: Record<number, string>;
  playersMetaMap?: Record<number, PlayerChatMeta>;
  translations: Record<string, string>;
}

export function ChatMessageRow({
  message,
  playerId,
  isGrouped,
  playersMap,
  playersMetaMap,
  translations,
}: ChatMessageRowProps) {
  const isBotMsg = isBotMessage(message);
  const isMe = !isBotMsg && message.playerId === playerId;
  const isPrivate = message.destinationId !== undefined;
  const name =
    playersMap[message.playerId] ??
    `${chatI18n.fallbackPlayer} ${message.playerId}`;
  const meta = playersMetaMap?.[message.playerId];
  const showBotAvatar = isBotMsg && !meta?.isAfkReplacement;
  const resolvedTone: BotTone =
    (isBotMsg ? message.tone : undefined) ?? meta?.botTone ?? "Friendly";
  const toneLabel = lobbyI18n.botTone[resolvedTone];
  const difficultyLabel = meta?.difficulty
    ? formatBotDifficulty(meta.difficulty, lobbyI18n.botSelection)
    : null;
  const renderedText = renderMessageText(message, translations);
  const theme = getMessageTheme({
    isBot: isBotMsg,
    isMe,
    isPrivate,
    tone: resolvedTone,
  });
  const formattedTime = formatMessageTime(message.timestamp);

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      className={cn(
        "flex w-full items-end gap-2",
        isMe ? "justify-end pl-10" : "justify-start pr-6",
        isGrouped ? "mt-0.5" : "mt-2.5 first:mt-0",
      )}
    >
      {!isMe &&
        (isGrouped ? (
          <span className="w-12 shrink-0" aria-hidden="true" />
        ) : (
          <PlayerAvatar
            playerId={message.playerId}
            name={name}
            isBot={showBotAvatar}
            botDifficulty={meta?.difficulty}
            botTone={showBotAvatar ? resolvedTone : undefined}
          />
        ))}
      <div
        className={cn(
          "flex min-w-0 max-w-full flex-col",
          isMe ? "items-end" : "flex-1 items-start",
        )}
      >
        {!isGrouped && (
          <span className="mb-1 flex flex-wrap items-center gap-1.5 px-1 text-[10px] font-medium text-zinc-500">
            <span>{name}</span>
            {isBotMsg && (
              <>
                {meta?.isAfkReplacement ? (
                  <Badge
                    variant="secondary"
                    className="h-3.5 bg-amber-500/15 px-1 text-[9px] font-semibold text-amber-300"
                  >
                    AFK
                  </Badge>
                ) : (
                  difficultyLabel && (
                    <Badge
                      variant="secondary"
                      className="h-3.5 bg-white/8 px-1 text-[9px] font-semibold text-zinc-300"
                    >
                      {difficultyLabel}
                    </Badge>
                  )
                )}
                <Badge
                  variant="secondary"
                  className="h-3.5 bg-white/8 px-1 text-[9px] font-semibold text-zinc-400"
                >
                  {toneLabel}
                </Badge>
              </>
            )}
            {isPrivate && (
              <Badge variant="secondary" className={DM_BADGE_CLASS}>
                <LockKeyhole className="size-2.5!" />
                {chatI18n.privateBadge}
              </Badge>
            )}
          </span>
        )}
        <Bubble
          align={isMe ? "end" : "start"}
          variant={isMe ? "default" : "secondary"}
          className="max-w-full"
        >
          <BubbleContent
            className={cn(
              theme.sheetBubbleClass,
              isGrouped && (isMe ? "rounded-tr-lg" : "rounded-tl-lg"),
            )}
          >
            <span>{renderedText}</span>
            {formattedTime && (
              <span
                className={cn(
                  "ml-2 inline-flex items-center gap-0.5 align-bottom text-[10px] tabular-nums",
                  isMe ? "text-zinc-500" : "text-zinc-400/75",
                )}
              >
                {formattedTime}
                {isMe && <Check className="size-2.5" />}
              </span>
            )}
          </BubbleContent>
        </Bubble>
      </div>
      {isMe &&
        (isGrouped ? (
          <span className="w-12 shrink-0" aria-hidden="true" />
        ) : (
          <PlayerAvatar playerId={message.playerId} name={name} isMe />
        ))}
    </motion.div>
  );
}
