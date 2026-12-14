"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, LockKeyhole, MessageCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { t } from "@/ui/i18n/core";
import { Badge } from "@/ui/components/badge";
import { BubbleGroup } from "@/ui/components/bubble";
import { Button } from "@/ui/components/button";
import { ScrollArea } from "@/ui/components/scroll-area";
import { canGroupWithPrevious } from "../model/format";
import { isSystemEvent } from "../model/selectors";
import type { ChatFeedItem } from "../model/types";
import { ChatMessageRow, type PlayerChatMeta } from "./ChatMessageRow";

const chatI18n = t("chat");

interface ChatMessageListProps {
  items: readonly ChatFeedItem[];
  playerId: number;
  activePrivateId: number | null;
  playersMap: Record<number, string>;
  playersMetaMap?: Record<number, PlayerChatMeta>;
  translations?: Record<string, string>;
}

export function ChatMessageList({
  items,
  playerId,
  activePrivateId,
  playersMap,
  playersMetaMap,
  translations = {},
}: ChatMessageListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const isNearBottomRef = useRef(true);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  useEffect(() => {
    const viewport = containerRef.current?.querySelector<HTMLElement>(
      '[data-slot="scroll-area-viewport"]',
    );
    if (!viewport) return;

    const handleScroll = () => {
      const distanceFromBottom =
        viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
      const nearBottom = distanceFromBottom <= 120;
      isNearBottomRef.current = nearBottom;
      setShowScrollBottom(!nearBottom);
    };

    viewport.addEventListener("scroll", handleScroll, { passive: true });
    return () => viewport.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    isNearBottomRef.current = true;
    messagesEndRef.current?.scrollIntoView({
      behavior: "auto",
      block: "end",
    });
  }, [items.length]);

  const scrollToBottom = () => {
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  };

  return (
    <div ref={containerRef} className="relative min-h-0 flex-1 flex flex-col">
      <ScrollArea className="min-h-0 flex-1 bg-[radial-gradient(circle_at_top,rgba(99,102,241,0.07),transparent_38%)]">
        <BubbleGroup className="min-h-full gap-1 px-3 py-4 sm:px-4">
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
                  {activePrivateId === null ? (
                    <MessageCircle />
                  ) : (
                    <LockKeyhole />
                  )}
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
                    className="flex justify-center py-1.5"
                  >
                    <Badge
                      variant="secondary"
                      className="bg-white/5 text-[10px] font-normal text-zinc-500"
                    >
                      {name}{" "}
                      {message.action === "joined"
                        ? chatI18n.joined
                        : chatI18n.left}
                    </Badge>
                  </motion.div>
                );
              }

              return (
                <ChatMessageRow
                  key={`${message.timestamp}-${message.playerId}-${index}`}
                  message={message}
                  playerId={playerId}
                  isGrouped={canGroupWithPrevious(items[index - 1], message)}
                  playersMap={playersMap}
                  playersMetaMap={playersMetaMap}
                  translations={translations}
                />
              );
            })}
          </AnimatePresence>
          <div ref={messagesEndRef} />
        </BubbleGroup>
      </ScrollArea>

      <AnimatePresence>
        {showScrollBottom && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center"
          >
            <Button
              type="button"
              size="xs"
              variant="secondary"
              onClick={scrollToBottom}
              className="pointer-events-auto rounded-full border border-white/15 bg-zinc-900/95 px-3 text-zinc-200 shadow-lg backdrop-blur-md hover:bg-zinc-800"
            >
              <ChevronDown className="size-3.5" />
              {chatI18n.scrollToLatest}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
