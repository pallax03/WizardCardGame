"use client";

import { useEffect, useRef } from "react";
import { Check, LockKeyhole, MessageCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { t } from "@/ui/i18n/core";
import { Badge } from "@/ui/components/badge";
import { Bubble, BubbleContent, BubbleGroup } from "@/ui/components/bubble";
import { ScrollArea } from "@/ui/components/scroll-area";
import { PlayerAvatar } from "@/ui/components/player-avatar";
import { renderTemplate } from "@wizard/bot-dialogue";
import type { BotTone } from "@wizard/protocol";
import { formatBotDifficulty } from "@/features/lobby-session/presence";
import { useDialogueTranslations } from "../hooks/useDialogueTranslations";
import { isBotMessage, isSystemEvent } from "../model/selectors";
import type { ChatFeedItem } from "../model/types";

const chatI18n = t("chat");

interface PlayerChatMeta {
  isBot: boolean;
  isAfkReplacement: boolean;
  difficulty?: string | null;
  botTone?: BotTone;
}

interface ChatMessageListProps {
  items: readonly ChatFeedItem[];
  playerId: number;
  activePrivateId: number | null;
  playersMap: Record<number, string>;
  playersMetaMap?: Record<number, PlayerChatMeta>;
  onUpdateBotTone?: (botId: number, tone: BotTone) => void | Promise<void>;
}

export function ChatMessageList({
  items,
  playerId,
  activePrivateId,
  playersMap,
  playersMetaMap,
  onUpdateBotTone,
}: ChatMessageListProps) {
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const translations = useDialogueTranslations();

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  }, [items.length, activePrivateId]);

  return (
    <ScrollArea className="min-h-0 flex-1 bg-[radial-gradient(circle_at_top,rgba(99,102,241,0.07),transparent_38%)]">
      <BubbleGroup className="min-h-full gap-3 px-3 py-5 sm:px-4">
        <AnimatePresence mode="popLayout" initial={false}>
          {items.length === 0 && (
            <motion.div
              key={`empty-${activePrivateId ?? "lobby"}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="m-auto flex max-w-56 flex-col items-center gap-3 py-16 text-center"
            >
              <span className="grid size-11 place-items-center rounded-full bg-white/5 text-zinc-500">
                {activePrivateId === null ? <MessageCircle /> : <LockKeyhole />}
              </span>
              <p className="text-sm text-zinc-500">
                {activePrivateId === null
                  ? chatI18n.emptyLobby
                  : chatI18n.emptyPrivate}
              </p>
            </motion.div>
          )}
          {items.map((message, index) => {
            if (isSystemEvent(message)) {
              const name =
                playersMap[message.playerId] ??
                `${chatI18n.fallbackPlayer} ${message.playerId}`;
              return (
                <motion.div
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  key={`${message.timestamp}-${index}`}
                  className="flex justify-center py-1"
                >
                  <Badge
                    variant="secondary"
                    className="bg-white/5 text-[10px] font-normal text-zinc-500"
                  >
                    {name}{" "}
                    {message.action === "joined" || message.action === "online"
                      ? chatI18n.joined
                      : chatI18n.left}
                  </Badge>
                </motion.div>
              );
            }

            const isBotMsg = isBotMessage(message);
            const isMe = !isBotMsg && message.playerId === playerId;
            const name =
              playersMap[message.playerId] ??
              `${chatI18n.fallbackPlayer} ${message.playerId}`;
            const meta = playersMetaMap?.[message.playerId];
            const showBotAvatar = isBotMsg && !meta?.isAfkReplacement;
            const resolvedTone: BotTone =
              (isBotMsg ? message.tone : undefined) ??
              meta?.botTone ??
              "Friendly";
            const lobbyI18n = t("lobby");
            const toneLabel = lobbyI18n.botTone[resolvedTone];
            const difficultyLabel = meta?.difficulty
              ? formatBotDifficulty(meta.difficulty, lobbyI18n.botSelection)
              : null;
            const renderedText = isBotMsg
              ? translations[message.lineId]
                ? renderTemplate(translations[message.lineId], message.params)
                : message.lineId
              : message.text;
            const botBubbleClass =
              resolvedTone === "Toxic"
                ? "border border-rose-500/30 bg-rose-950/35 text-rose-100"
                : "border border-indigo-500/30 bg-indigo-950/35 text-indigo-100";

            return (
              <motion.div
                layout
                initial={{ opacity: 0, y: 10, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                key={`${message.timestamp}-${message.playerId}-${index}`}
                className={`flex w-full items-end gap-2 ${isMe ? "justify-end pl-10" : "justify-start pr-6"}`}
              >
                {!isMe && (
                  <PlayerAvatar
                    playerId={message.playerId}
                    name={name}
                    isBot={showBotAvatar}
                    botDifficulty={meta?.difficulty}
                    botTone={showBotAvatar ? resolvedTone : undefined}
                    onUpdateBotTone={
                      showBotAvatar && onUpdateBotTone
                        ? (tone) => onUpdateBotTone(message.playerId, tone)
                        : undefined
                    }
                  />
                )}
                <div
                  className={`flex min-w-0 max-w-full flex-col ${isMe ? "items-end" : "flex-1 items-start"}`}
                >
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
                  </span>
                  <Bubble
                    align={isMe ? "end" : "start"}
                    variant={isMe ? "default" : "secondary"}
                    className="max-w-full"
                  >
                    <BubbleContent
                      className={
                        isBotMsg
                          ? botBubbleClass
                          : isMe
                            ? "bg-zinc-200 text-zinc-900"
                            : "bg-zinc-800/90 text-zinc-100"
                      }
                    >
                      {renderedText}
                    </BubbleContent>
                  </Bubble>
                  {isMe && (
                    <span className="mt-1 flex items-center gap-0.5 px-1 text-[9px] text-zinc-600">
                      <Check className="size-2.5" /> {chatI18n.sent}
                    </span>
                  )}
                </div>
                {isMe && (
                  <PlayerAvatar playerId={message.playerId} name={name} isMe />
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
        <div ref={messagesEndRef} />
      </BubbleGroup>
    </ScrollArea>
  );
}
