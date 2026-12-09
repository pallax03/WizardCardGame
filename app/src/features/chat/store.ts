import { createStore } from "zustand/vanilla";
import { useStore } from "zustand";
import type {
  ChatContext,
  ChatFeedItem,
  ChatState,
  ChatStore,
} from "./model/types";
import { isTextMessage } from "./model/selectors";

const INITIAL_STATE = {
  isOpen: false,
  activeChannel: { type: "lobby" },
  items: [],
  unreadLobby: 0,
  unreadPrivate: {},
} satisfies ChatState;

const MAX_CHAT_ITEMS = 200;

const PRESENCE_SYSTEM_ACTIONS = new Set([
  "joined",
  "left",
  "online",
  "offline",
]);

function shouldIgnoreItem(item: ChatFeedItem, ctx: ChatContext): boolean {
  if (item.type !== "system") return false;
  if (!PRESENCE_SYSTEM_ACTIONS.has(item.action)) return true;
  if (item.playerId === ctx.myPlayerId) return true;
  if (ctx.botIds?.has(item.playerId)) return true;
  return false;
}

export function createChatStore(initialOverrides?: Partial<ChatState>) {
  return createStore<ChatStore>()((set) => ({
    ...INITIAL_STATE,
    ...initialOverrides,

    receiveItem: (item, ctx) => {
      if (shouldIgnoreItem(item, ctx)) return;

      set((state) => {
        const nextItems = [...state.items, item].slice(-MAX_CHAT_ITEMS);

        if (!isTextMessage(item) || item.playerId === ctx.myPlayerId) {
          return { items: nextItems };
        }

        if (item.destinationId === undefined) {
          const isViewingLobby =
            state.isOpen && state.activeChannel.type === "lobby";
          return {
            items: nextItems,
            unreadLobby: isViewingLobby
              ? state.unreadLobby
              : state.unreadLobby + 1,
          };
        }

        const senderId = item.playerId;
        const isViewingThisPeer =
          state.isOpen &&
          state.activeChannel.type === "private" &&
          state.activeChannel.peerId === senderId;

        if (isViewingThisPeer) {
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

    openLobbyChat: () =>
      set({
        isOpen: true,
        activeChannel: { type: "lobby" },
        unreadLobby: 0,
      }),

    openPrivateChat: (peerId) =>
      set((state) => {
        const restUnread = { ...state.unreadPrivate };
        delete restUnread[peerId];
        return {
          isOpen: true,
          activeChannel: { type: "private", peerId },
          unreadPrivate: restUnread,
        };
      }),

    closeChat: () => set({ isOpen: false }),

    reset: () => set(INITIAL_STATE),
  }));
}

export const chatStore = createChatStore();

export function useChatStore<T>(selector: (state: ChatStore) => T): T {
  return useStore(chatStore, selector);
}
