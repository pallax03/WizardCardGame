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
  it("increments lobby unread when receiving a lobby message while closed", () => {
    const store = createChatStore();

    store
      .getState()
      .receiveItem(makeChatMessage({ playerId: ALICE, text: "Ciao!" }), ctx);

    const state = store.getState();
    expect(state.items).toHaveLength(1);
    expect(state.unreadLobby).toBe(1);
    expect(selectTotalUnread(state)).toBe(1);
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

  it("handles public and DM BotMessage items and updates unread counters", () => {
    const store = createChatStore();
    const { receiveItem, openPrivateChat } = store.getState();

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
    expect(store.getState().unreadPrivate[99]).toBe(1);
    expect(selectPrivatePeers(store.getState(), ME)).toEqual([99]);

    openPrivateChat(99);
    expect(selectVisibleItems(store.getState())).toHaveLength(1);
    expect(store.getState().unreadPrivate[99]).toBeUndefined();
  });

  it("ignores non-presence system events such as bot_tone_changed", () => {
    const store = createChatStore();
    store.getState().receiveItem(
      {
        type: "system",
        playerId: 99,
        action: "bot_tone_changed",
        timestamp: "2026-12-08T10:00:00.000Z",
      },
      ctx,
    );
    expect(store.getState().items).toHaveLength(0);
  });
});
