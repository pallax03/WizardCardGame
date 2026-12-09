"use client";

import { useMemo } from "react";
import { MotionConfig } from "motion/react";

import { t } from "@/ui/i18n/core";
import { useLobbySession } from "@/features/lobby-session";
import { updateBotToneAction } from "@/features/lobby/api";
import type { BotTone } from "@wizard/protocol";
import { isBotPlayer } from "@/features/lobby-session/presence";
import { Sheet, SheetContent } from "@/ui/components/sheet";
import { Skeleton } from "@/ui/components/skeleton";

import { selectPrivatePeers, selectVisibleItems } from "../model/selectors";
import { chatStore, useChatStore } from "../store";
import { ChatHeader } from "./ChatHeader";
import { ChatInput } from "./ChatInput";
import { ChatMessageList } from "./ChatMessageList";

export function ChatSheet() {
  const {
    lobbyId,
    playerId,
    lobby,
    connectedPlayerIds,
    connectionState,
    sendMessage,
    refreshLobby,
  } = useLobbySession();

  const isOpen = useChatStore((s) => s.isOpen);
  const activeChannel = useChatStore((s) => s.activeChannel);
  const items = useChatStore((s) => s.items);
  const unreadPrivate = useChatStore((s) => s.unreadPrivate);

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
      <Sheet open={isOpen} onOpenChange={handleOpenChange}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="inset-x-0 bottom-0 h-[min(88svh,46rem)]! max-h-[calc(100svh-env(safe-area-inset-top))] w-full origin-bottom overflow-hidden rounded-t-[1.75rem] border-white/10 bg-zinc-950/98 p-0 text-white shadow-2xl sm:right-6! sm:left-auto! sm:bottom-24 sm:h-[min(72svh,40rem)] sm:max-h-[calc(100svh-7rem)] sm:w-104 sm:origin-bottom-right sm:rounded-[1.75rem] sm:border sm:data-ending-style:translate-x-8 sm:data-ending-style:translate-y-0 sm:data-starting-style:translate-x-8 sm:data-starting-style:translate-y-0"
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
            onUpdateBotTone={
              lobbyId
                ? async (botId: number, tone: BotTone) => {
                    await updateBotToneAction(lobbyId, botId, tone);
                    await refreshLobby();
                  }
                : undefined
            }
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
