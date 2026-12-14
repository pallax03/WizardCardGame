import { describe, expect, it } from "vitest";
import type { ChatMessage, SystemEvent } from "@wizard/protocol";
import { createChatStore } from "./store";
import {
  selectPrivatePeers,
  selectPrivateUnread,
  selectTotalUnread,
  selectVisibleItems,
} from "./model/selectors";

const ME = 1;
const ALICE = 2;
const BOB = 3;
const BOT = 99;

const ctx = { myPlayerId: ME, botIds: new Set([BOT]) } as const;

const makeChatMessage = (
  overrides: Partial<ChatMessage> & Pick<ChatMessage, "playerId" | "text">,
): ChatMessage => ({
  type: "message",
  timestamp: "2026-01-01T12:00:00.000Z",
  ...overrides,
});

const makeSystemEvent = (
  overrides: Partial<SystemEvent> & Pick<SystemEvent, "playerId" | "action">,
): SystemEvent => ({
  type: "system",
  timestamp: "2026-01-01T12:00:00.000Z",
  ...overrides,
});

describe("ChatStore", () => {
  it("queues lobby toast when closed and promotes to unread only on expiry", () => {
    const store = createChatStore();

    store
      .getState()
      .receiveItem(makeChatMessage({ playerId: ALICE, text: "Ciao!" }), ctx);

    const queuedState = store.getState();
    expect(queuedState.items).toHaveLength(1);
    expect(queuedState.toasts).toHaveLength(1);
    expect(queuedState.unreadLobby).toBe(0);
    expect(selectTotalUnread(queuedState)).toBe(0);

    store.getState().expireToast(queuedState.toasts[0].id);

    const expiredState = store.getState();
    expect(expiredState.toasts).toHaveLength(0);
    expect(expiredState.unreadLobby).toBe(1);
    expect(expiredState.badgePulseNonce).toBe(1);
    expect(selectTotalUnread(expiredState)).toBe(1);
  });

  it("does not increment unread when receiving my own message", () => {
    const store = createChatStore();

    store
      .getState()
      .receiveItem(makeChatMessage({ playerId: ME, text: "Eccomi" }), ctx);

    expect(store.getState().items).toHaveLength(1);
    expect(selectTotalUnread(store.getState())).toBe(0);
  });

  it("does not increment lobby unread when lobby chat is already open", () => {
    const store = createChatStore();
    store.getState().openLobbyChat();

    store
      .getState()
      .receiveItem(makeChatMessage({ playerId: ALICE, text: "Pronti?" }), ctx);

    expect(store.getState().unreadLobby).toBe(0);
  });

  it("tracks private unread per peer and clears it when opening that private chat", () => {
    const store = createChatStore();
    store.getState().openLobbyChat(); // aperta su lobby, non su Alice

    store
      .getState()
      .receiveItem(
        makeChatMessage({ playerId: ALICE, destinationId: ME, text: "Psst" }),
        ctx,
      );
    store
      .getState()
      .receiveItem(
        makeChatMessage({ playerId: BOB, destinationId: ME, text: "Hey" }),
        ctx,
      );

    expect(selectPrivateUnread(store.getState(), ALICE)).toBe(1);
    expect(selectPrivateUnread(store.getState(), BOB)).toBe(1);
    expect(selectTotalUnread(store.getState())).toBe(2);

    store.getState().openPrivateChat(ALICE);

    expect(selectPrivateUnread(store.getState(), ALICE)).toBe(0);
    expect(selectPrivateUnread(store.getState(), BOB)).toBe(1);
    expect(selectTotalUnread(store.getState())).toBe(1);
  });

  it("ignores system events for myself and bots, and never counts them as unread", () => {
    const store = createChatStore();

    store
      .getState()
      .receiveItem(makeSystemEvent({ playerId: ME, action: "joined" }), ctx);
    store
      .getState()
      .receiveItem(makeSystemEvent({ playerId: BOT, action: "joined" }), ctx);
    store
      .getState()
      .receiveItem(makeSystemEvent({ playerId: ALICE, action: "joined" }), ctx);

    const state = store.getState();
    expect(state.items).toHaveLength(1);
    expect(state.items[0].playerId).toBe(ALICE);
    expect(selectTotalUnread(state)).toBe(0);
  });

  it("filters visible items and extracts unique private peers via selectors", () => {
    const store = createChatStore();
    const { receiveItem, openPrivateChat } = store.getState();

    receiveItem(makeChatMessage({ playerId: ALICE, text: "Pubblico" }), ctx);
    receiveItem(
      makeChatMessage({
        playerId: ALICE,
        destinationId: ME,
        text: "Privato 1",
      }),
      ctx,
    );
    receiveItem(
      makeChatMessage({ playerId: ME, destinationId: ALICE, text: "Risposta" }),
      ctx,
    );
    receiveItem(
      makeChatMessage({
        playerId: BOB,
        destinationId: ME,
        text: "Privato Bob",
      }),
      ctx,
    );

    expect(selectVisibleItems(store.getState())).toHaveLength(1);
    expect(selectPrivatePeers(store.getState(), ME)).toEqual([ALICE, BOB]);

    openPrivateChat(ALICE);
    expect(selectVisibleItems(store.getState())).toHaveLength(2);
  });

  it("handles public and DM BotMessage items and promotes unread on expiry", () => {
    const store = createChatStore();
    const { receiveItem, openPrivateChat, expireToast } = store.getState();

    receiveItem(
      {
        type: "bot_message",
        playerId: 99,
        lineId: "high_bid_toxic_1",
        params: { actor: "Alice", bid: 4, round: 5 },
        tone: "Toxic",
        timestamp: "2026-12-08T10:00:00.000Z",
      },
      ctx,
    );
    expect(store.getState().unreadLobby).toBe(0);
    expect(store.getState().toasts).toHaveLength(1);
    expireToast(store.getState().toasts[0].id);
    expect(store.getState().unreadLobby).toBe(1);
    expect(selectVisibleItems(store.getState())).toHaveLength(1);

    receiveItem(
      {
        type: "bot_message",
        playerId: 99,
        destinationId: ME,
        lineId: "wizard_overtake_toxic_1",
        params: { target: "Me" },
        tone: "Toxic",
        timestamp: "2026-12-08T10:00:05.000Z",
      },
      ctx,
    );
    expect(store.getState().unreadPrivate[99]).toBeUndefined();
    expireToast(store.getState().toasts[0].id);
    expect(store.getState().unreadPrivate[99]).toBe(1);
    expect(selectPrivatePeers(store.getState(), ME)).toEqual([99]);

    openPrivateChat(99);
    expect(selectVisibleItems(store.getState())).toHaveLength(1);
    expect(store.getState().unreadPrivate[99]).toBeUndefined();
  });

  it("ignores non-presence and transient online/offline system events", () => {
    const store = createChatStore();
    for (const action of ["config_updated", "online", "offline"] as const) {
      store.getState().receiveItem(
        {
          type: "system",
          playerId: ALICE,
          action,
          timestamp: "2026-12-08T10:00:00.000Z",
        },
        ctx,
      );
    }
    expect(store.getState().items).toHaveLength(0);

    store
      .getState()
      .receiveItem(makeSystemEvent({ playerId: ALICE, action: "left" }), ctx);
    expect(store.getState().items).toHaveLength(1);
  });

  it("keeps FIFO queue up to 10 toasts, marks dismiss as read, and promotes other channels on open", () => {
    const store = createChatStore();

    store
      .getState()
      .receiveItem(makeChatMessage({ playerId: ME, text: "Mio" }), ctx);
    store
      .getState()
      .receiveItem(makeSystemEvent({ playerId: ALICE, action: "joined" }), ctx);
    expect(store.getState().toasts).toHaveLength(0);

    for (let i = 1; i <= 11; i++) {
      store
        .getState()
        .receiveItem(
          makeChatMessage({ playerId: ALICE, text: `Msg ${i}` }),
          ctx,
        );
    }

    expect(store.getState().toasts).toHaveLength(10);
    expect((store.getState().toasts[0].item as ChatMessage).text).toBe("Msg 2");
    expect(store.getState().unreadLobby).toBe(1);

    const secondToastId = store.getState().toasts[0].id;
    store.getState().dismissToast(secondToastId);
    expect(store.getState().toasts).toHaveLength(9);
    expect(store.getState().unreadLobby).toBe(1);
    expect(store.getState().badgePulseNonce).toBe(0);

    store.getState().receiveItem(
      makeChatMessage({
        playerId: BOB,
        destinationId: ME,
        text: "DM mentre chiusa",
      }),
      ctx,
    );
    store.getState().openLobbyChat();
    expect(store.getState().toasts).toHaveLength(0);
    expect(store.getState().unreadLobby).toBe(0);
    expect(store.getState().unreadPrivate[BOB]).toBe(1);
    expect(store.getState().focusInputNonce).toBe(0);

    store.getState().openPrivateChat(ALICE, { focusInput: true });
    expect(store.getState().focusInputNonce).toBe(1);
  });

  it("persists items in sessionStorage and hydrates without replaying toasts", () => {
    const storage = new Map<string, string>();
    const originalWindow = globalThis.window;
    Object.defineProperty(globalThis, "window", {
      value: {
        sessionStorage: {
          getItem: (k: string) => storage.get(k) ?? null,
          setItem: (k: string, v: string) => void storage.set(k, v),
        },
      },
      configurable: true,
    });

    try {
      const storeA = createChatStore();
      storeA.getState().hydrate("lobby-1");
      storeA
        .getState()
        .receiveItem(
          makeChatMessage({ playerId: ALICE, text: "Salvato" }),
          ctx,
        );
      expect(storeA.getState().toasts).toHaveLength(1);

      const storeB = createChatStore();
      storeB.getState().hydrate("lobby-1");
      expect(storeB.getState().items).toHaveLength(1);
      expect(storeB.getState().toasts).toHaveLength(0);
    } finally {
      Object.defineProperty(globalThis, "window", {
        value: originalWindow,
        configurable: true,
      });
    }
  });
});
