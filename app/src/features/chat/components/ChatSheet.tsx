"use client";

import { useMemo } from "react";
import { MotionConfig } from "motion/react";

import { t } from "@/ui/i18n/core";
import { useLobbySession } from "@/features/lobby-session";
import { isBotPlayer } from "@/features/lobby-session/presence";
import { Sheet, SheetContent } from "@/ui/components/sheet";
import { Skeleton } from "@/ui/components/skeleton";

import { selectPrivatePeers, selectVisibleItems } from "../model/selectors";
import { useIsDesktop } from "../model/useIsDesktop";
import { chatStore, useChatStore } from "../store";
import { ChatHeader } from "./ChatHeader";
import { ChatInput } from "./ChatInput";
import { ChatMessageList } from "./ChatMessageList";

interface ChatSheetProps {
  translations?: Record<string, string>;
}

export function ChatSheet({ translations = {} }: ChatSheetProps) {
  const { playerId, lobby, connectedPlayerIds, connectionState, sendMessage } =
    useLobbySession();

  const isOpen = useChatStore((s) => s.isOpen);
  const activeChannel = useChatStore((s) => s.activeChannel);
  const items = useChatStore((s) => s.items);
  const unreadPrivate = useChatStore((s) => s.unreadPrivate);
  const focusInputNonce = useChatStore((s) => s.focusInputNonce);

  const isDesktop = useIsDesktop();

  const playersMap = useMemo(
    () =>
      Object.fromEntries(
        (lobby?.players ?? []).map((player) => [player.id, player.name]),
      ),
    [lobby?.players],
  );

  const playersMetaMap = useMemo(
    () =>
      Object.fromEntries(
        (lobby?.players ?? []).map((player) => [
          player.id,
          {
            isBot: isBotPlayer(player),
            isAfkReplacement: Boolean(player.isAfkReplacement),
            difficulty: player.difficulty,
            botTone: player.botTone,
          },
        ]),
      ),
    [lobby?.players],
  );

  const humanConnectedPlayerIds = useMemo(() => {
    const botIds = new Set(
      (lobby?.players ?? [])
        .filter((player) => isBotPlayer(player))
        .map((player) => player.id),
    );
    return connectedPlayerIds.filter((id) => !botIds.has(id));
  }, [connectedPlayerIds, lobby?.players]);

  const visibleItems = useMemo(
    () => selectVisibleItems({ activeChannel, items }),
    [activeChannel, items],
  );

  const privatePeers = useMemo(
    () => (playerId === null ? [] : selectPrivatePeers({ items }, playerId)),
    [items, playerId],
  );

  if (playerId === null) {
    return (
      <Skeleton className="fixed right-4 bottom-4 z-90 size-14 rounded-full sm:right-6 sm:bottom-6" />
    );
  }

  const activePrivateId =
    activeChannel.type === "private" ? activeChannel.peerId : null;
  const privateName =
    activePrivateId === null ? null : (playersMap[activePrivateId] ?? null);

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      chatStore.getState().closeChat();
      return;
    }
    if (activePrivateId !== null) {
      chatStore.getState().openPrivateChat(activePrivateId);
    } else {
      chatStore.getState().openLobbyChat();
    }
  };

  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ type: "spring", stiffness: 420, damping: 34 }}
    >
      <Sheet
        open={isOpen}
        onOpenChange={handleOpenChange}
        modal={!isDesktop}
        disablePointerDismissal={isDesktop}
      >
        <SheetContent
          side="bottom"
          showCloseButton={false}
          showOverlay={!isDesktop}
          className="inset-x-0 bottom-0 h-[min(88svh,46rem)]! max-h-[calc(100svh-env(safe-area-inset-top))] w-full origin-bottom overflow-hidden rounded-t-[1.75rem] border-white/10 bg-zinc-950/98 p-0 text-white shadow-2xl sm:top-auto! sm:right-4! sm:bottom-4! sm:left-auto! sm:h-[min(68svh,36rem)]! sm:max-h-[calc(100svh-2rem)] sm:w-96 sm:max-w-96 sm:origin-bottom-right sm:rounded-2xl sm:border sm:border-white/12 sm:bg-zinc-950/92 sm:backdrop-blur-xl"
        >
          <ChatHeader
            activePrivateId={activePrivateId}
            privateName={privateName}
            connectionState={connectionState}
            connectedPlayerIds={humanConnectedPlayerIds}
            privatePeers={privatePeers}
            playersMap={playersMap}
            unreadPrivate={unreadPrivate}
            onClosePrivate={() => chatStore.getState().openLobbyChat()}
            onOpenPrivate={(peerId) =>
              chatStore.getState().openPrivateChat(peerId)
            }
          />

          <ChatMessageList
            items={visibleItems}
            playerId={playerId}
            activePrivateId={activePrivateId}
            playersMap={playersMap}
            playersMetaMap={playersMetaMap}
            translations={translations}
          />

          {activePrivateId !== null &&
          playersMetaMap[activePrivateId]?.isBot ? (
            <div className="shrink-0 border-t border-white/8 px-4 py-3 text-center text-xs text-zinc-500">
              {t("chat").botDmReadOnly}
            </div>
          ) : (
            <ChatInput
              activePrivateId={activePrivateId}
              connectionState={connectionState}
              focusNonce={focusInputNonce}
              onSendMessage={(text) =>
                sendMessage(text, activePrivateId ?? undefined)
              }
            />
          )}
        </SheetContent>
      </Sheet>
    </MotionConfig>
  );
}
