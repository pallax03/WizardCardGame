import type { ChatMessage, SystemEvent } from "@wizard/protocol";
import type { ChatFeedItem, ChatState } from "./types";

export const isChatMessage = (item: ChatFeedItem): item is ChatMessage =>
  item.type === "message";

export const isSystemEvent = (item: ChatFeedItem): item is SystemEvent =>
  item.type === "system";

export function selectVisibleItems(
  state: Pick<ChatState, "activeChannel" | "items">,
): readonly ChatFeedItem[] {
  const { activeChannel, items } = state;

  if (activeChannel.type === "lobby") {
    return items.filter(
      (item) => !isChatMessage(item) || item.destinationId === undefined,
    );
  }

  const { peerId } = activeChannel;
  return items.filter(
    (item): item is ChatMessage =>
      isChatMessage(item) &&
      item.destinationId !== undefined &&
      (item.playerId === peerId || item.destinationId === peerId),
  );
}

export function selectPrivatePeers(
  state: Pick<ChatState, "items">,
  myPlayerId: number,
): readonly number[] {
  const peers = new Set<number>();

  for (const item of state.items) {
    if (!isChatMessage(item) || item.destinationId === undefined) continue;

    const peerId =
      item.playerId === myPlayerId ? item.destinationId : item.playerId;

    if (peerId !== myPlayerId) {
      peers.add(peerId);
    }
  }

  return Array.from(peers);
}

export function selectTotalUnread(state: ChatState): number {
  const privateSum = Object.values(state.unreadPrivate).reduce(
    (acc, count) => acc + count,
    0,
  );
  return state.unreadLobby + privateSum;
}

export function selectPrivateUnread(state: ChatState, peerId: number): number {
  return state.unreadPrivate[peerId] ?? 0;
}
