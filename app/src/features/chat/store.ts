import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import type {
  ChatChannel,
  ChatContext,
  ChatFeedItem,
  ChatState,
  ChatStore,
  ChatToast,
} from "./model/types";
import { isTextMessage } from "./model/selectors";
import { readStoredItems, writeStoredItems } from "./model/storage";

const INITIAL_STATE: ChatState = {
  lobbyId: null,
  isOpen: false,
  activeChannel: { type: "lobby" },
  items: [],
  toasts: [],
  unreadLobby: 0,
  unreadPrivate: {},
  focusInputNonce: 0,
  badgePulseNonce: 0,
};

const MAX_CHAT_ITEMS = 200;
const MAX_CHAT_TOASTS = 10;

const PRESENCE_SYSTEM_ACTIONS = new Set(["joined", "left"]);

let toastSeq = 0;

function shouldIgnoreItem(item: ChatFeedItem, ctx: ChatContext): boolean {
  if (item.type !== "system") return false;
  if (!PRESENCE_SYSTEM_ACTIONS.has(item.action)) return true;
  if (item.playerId === ctx.myPlayerId) return true;
  if (ctx.botIds?.has(item.playerId)) return true;
  return false;
}

function promoteToastsToUnread(
  toasts: readonly ChatToast[],
  unreadLobby: number,
  unreadPrivate: Readonly<Record<number, number>>,
  skipChannel?: ChatChannel,
): {
  unreadLobby: number;
  unreadPrivate: Readonly<Record<number, number>>;
} {
  let nextLobby = unreadLobby;
  const nextPrivate = { ...unreadPrivate };

  for (const toast of toasts) {
    const { item } = toast;
    if (item.destinationId === undefined) {
      if (skipChannel?.type !== "lobby") {
        nextLobby += 1;
      }
    } else if (
      skipChannel?.type !== "private" ||
      skipChannel.peerId !== item.playerId
    ) {
      nextPrivate[item.playerId] = (nextPrivate[item.playerId] ?? 0) + 1;
    }
  }

  return { unreadLobby: nextLobby, unreadPrivate: nextPrivate };
}

export function createChatStore(initialOverrides?: Partial<ChatState>) {
  return createStore<ChatStore>()((set, get) => ({
    ...INITIAL_STATE,
    ...initialOverrides,

    hydrate: (lobbyId) => {
      if (get().lobbyId === lobbyId) return;
      const items = readStoredItems(lobbyId, MAX_CHAT_ITEMS);
      set({
        ...INITIAL_STATE,
        lobbyId,
        items,
      });
    },

    receiveItem: (item, ctx) => {
      if (shouldIgnoreItem(item, ctx)) return;

      set((state) => {
        const nextItems = [...state.items, item].slice(-MAX_CHAT_ITEMS);
        writeStoredItems(state.lobbyId, nextItems);

        if (!isTextMessage(item) || item.playerId === ctx.myPlayerId) {
          return { items: nextItems };
        }

        if (!state.isOpen) {
          const evicted =
            state.toasts.length >= MAX_CHAT_TOASTS ? [state.toasts[0]] : [];
          const kept =
            state.toasts.length >= MAX_CHAT_TOASTS
              ? state.toasts.slice(1)
              : state.toasts;
          const promoted = promoteToastsToUnread(
            evicted,
            state.unreadLobby,
            state.unreadPrivate,
          );
          const nextToast: ChatToast = {
            id: `toast-${++toastSeq}`,
            item,
            createdAt: Date.now(),
          };
          return {
            items: nextItems,
            toasts: [...kept, nextToast],
            unreadLobby: promoted.unreadLobby,
            unreadPrivate: promoted.unreadPrivate,
          };
        }

        if (item.destinationId === undefined) {
          if (state.activeChannel.type === "lobby") {
            return { items: nextItems };
          }
          return { items: nextItems, unreadLobby: state.unreadLobby + 1 };
        }

        const senderId = item.playerId;
        if (
          state.activeChannel.type === "private" &&
          state.activeChannel.peerId === senderId
        ) {
          return { items: nextItems };
        }

        return {
          items: nextItems,
          unreadPrivate: {
            ...state.unreadPrivate,
            [senderId]: (state.unreadPrivate[senderId] ?? 0) + 1,
          },
        };
      });
    },

    openLobbyChat: (opts) =>
      set((state) => {
        const promoted = promoteToastsToUnread(
          state.toasts,
          state.unreadLobby,
          state.unreadPrivate,
          { type: "lobby" },
        );
        return {
          isOpen: true,
          activeChannel: { type: "lobby" },
          unreadLobby: 0,
          unreadPrivate: promoted.unreadPrivate,
          toasts: [],
          focusInputNonce: opts?.focusInput
            ? state.focusInputNonce + 1
            : state.focusInputNonce,
        };
      }),

    openPrivateChat: (peerId, opts) =>
      set((state) => {
        const promoted = promoteToastsToUnread(
          state.toasts,
          state.unreadLobby,
          state.unreadPrivate,
          { type: "private", peerId },
        );
        const restUnread = { ...promoted.unreadPrivate };
        delete restUnread[peerId];
        return {
          isOpen: true,
          activeChannel: { type: "private", peerId },
          unreadLobby: promoted.unreadLobby,
          unreadPrivate: restUnread,
          toasts: [],
          focusInputNonce: opts?.focusInput
            ? state.focusInputNonce + 1
            : state.focusInputNonce,
        };
      }),

    closeChat: () => set({ isOpen: false }),

    dismissToast: (id) =>
      set((state) => ({
        toasts: state.toasts.filter((toast) => toast.id !== id),
      })),

    expireToast: (id) =>
      set((state) => {
        const target = state.toasts.find((toast) => toast.id === id);
        if (!target) return state;
        const promoted = promoteToastsToUnread(
          [target],
          state.unreadLobby,
          state.unreadPrivate,
        );
        return {
          toasts: state.toasts.filter((toast) => toast.id !== id),
          unreadLobby: promoted.unreadLobby,
          unreadPrivate: promoted.unreadPrivate,
          badgePulseNonce: state.badgePulseNonce + 1,
        };
      }),

    clearToasts: () => set({ toasts: [] }),

    reset: () => set(INITIAL_STATE),
  }));
}

export const chatStore = createChatStore();

export function useChatStore<T>(selector: (state: ChatStore) => T): T {
  return useStore(chatStore, selector);
}
