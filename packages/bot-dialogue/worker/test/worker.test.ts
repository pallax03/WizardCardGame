import {
  createDialogueDirector,
  defineScenario,
  type LobbyContext,
} from "@wizard/bot-dialogue";
import { describe, expect, it, vi } from "vitest";

import { outboundChannelFor } from "../src/channels.ts";
import { createDialogueWorker } from "../src/worker.ts";
import { InMemoryDialogueStore, line, wrapEvent } from "./helpers.ts";

describe("DialogueWorker (ingress, routing & system events)", () => {
  const lobby: LobbyContext = {
    lobbyId: "banana",
    players: [
      { id: 0, name: "Alex", difficulty: null, isOnline: true },
      { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Toxic" },
    ],
  };

  it("publishes DM replies, drops private channels, and selectively invalidates cache", async () => {
    const store = new InMemoryDialogueStore();
    const published: Array<{ channel: string; payload: string }> = [];
    const invalidate = vi.fn();

    const worker = createDialogueWorker({
      director: createDialogueDirector({
        scenarios: [
          defineScenario({
            id: "wizard-overtake",
            factType: "TRICK_ENDED",
            lane: "CLIMAX",
            voice: "ACTOR",
            match: (f) => f.winningCard.type === "Wizard",
          }),
        ],
        catalog: {
          getLines: async () => [
            line("wiz_dm_1", "wizard-overtake", "Toxic", 1, "dm"),
          ],
        },
        memory: store,
        clock: () => 5_000,
        random: () => 0,
      }),
      store,
      lobbyDirectory: { getLobby: async () => lobby, invalidate },
      publish: async (channel, payload) => {
        published.push({ channel, payload });
      },
    });

    const gameStarted = wrapEvent({
      type: "LifecycleEvent",
      action: "GameStarted",
      fields: { playersIds: [0, 1] },
    });
    await worker.handleMessage("channel:banana:0", gameStarted);
    expect(store.resetCount).toBe(0);

    await worker.handleMessage("channel:banana", gameStarted);
    expect(store.resetCount).toBe(1);
    expect(invalidate).toHaveBeenCalledTimes(1);

    await worker.handleMessage(
      "channel:banana",
      JSON.stringify({ type: "system", playerId: 0, action: "paused" }),
    );
    expect(invalidate).toHaveBeenCalledTimes(1);

    await worker.handleMessage(
      "channel:banana",
      JSON.stringify({ type: "system", playerId: 1, action: "config_updated" }),
    );
    expect(invalidate).toHaveBeenCalledTimes(2);

    const ten = { type: "Standard", color: "Red", rank: 10 };
    const wiz = { type: "Wizard", id: 1 };
    await worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ProgressEvent",
        action: "RoundStarted",
        fields: { round: 1, trump: { type: "Absent" } },
      }),
    );
    await worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ActionEvent",
        action: "CardPlayed",
        playerId: 0,
        fields: { card: ten, winningCard: ten },
      }),
    );
    await worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ActionEvent",
        action: "CardPlayed",
        playerId: 1,
        fields: { card: wiz, winningCard: wiz },
      }),
    );
    await worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ProgressEvent",
        action: "TrickWon",
        playerId: 1,
        fields: { tricksWon: 1, trickedCards: [ten, wiz] },
      }),
    );

    expect(published).toHaveLength(1);
    expect(published[0].channel).toBe("channel:banana:0");
    expect(JSON.parse(published[0].payload)).toMatchObject({
      type: "bot_message",
      playerId: 1,
      destinationId: 0,
      lineId: "wiz_dm_1",
      tone: "Toxic",
    });
  });

  it("routes public BotMessages to channel:<lobbyId>", () => {
    expect(
      outboundChannelFor("banana", {
        type: "bot_message",
        playerId: 1,
        lineId: "hi_1",
        params: {},
        timestamp: "2026-12-01T00:00:00.000Z",
      }),
    ).toBe("channel:banana");
  });

  it("serializes concurrent messages per lobby so cooldown is never bypassed", async () => {
    const store = new InMemoryDialogueStore();
    const published: string[] = [];
    const worker = createDialogueWorker({
      director: createDialogueDirector({
        scenarios: [
          defineScenario({
            id: "any-bid",
            factType: "BID_PLACED",
            lane: "BANTER",
            voice: "NOT_ACTOR",
            match: () => true,
          }),
        ],
        catalog: { getLines: async () => [line("bid_1", "any-bid")] },
        memory: store,
        cooldownMs: 10_000,
        clock: () => 5_000,
        random: () => 0,
      }),
      store,
      lobbyDirectory: { getLobby: async () => lobby, invalidate: () => {} },
      publish: async (_channel, payload) => {
        published.push(payload);
      },
    });

    await worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ProgressEvent",
        action: "RoundStarted",
        fields: { round: 2, trump: { type: "Absent" } },
      }),
    );

    const bidMsg = wrapEvent({
      type: "ActionEvent",
      action: "BidPlaced",
      playerId: 0,
      fields: { bid: 1 },
    });
    await Promise.all([
      worker.handleMessage("channel:banana", bidMsg),
      worker.handleMessage("channel:banana", bidMsg),
    ]);
    expect(published).toHaveLength(1);
  });

  it("reacts to afk_replaced, strikes_N (via refreshed lobby), and GameEnded", async () => {
    const store = new InMemoryDialogueStore();
    const published: Array<{ channel: string; payload: string }> = [];
    const invalidate = vi.fn();
    let currentLobby: LobbyContext = {
      lobbyId: "banana",
      maxStrikes: 3,
      players: [
        { id: 0, name: "Alex", difficulty: null, isOnline: true, strikes: 2 },
        { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Toxic" },
      ],
    };

    const worker = createDialogueWorker({
      director: createDialogueDirector({
        scenarios: [
          defineScenario({
            id: "strike-warn",
            factType: "STRIKE_RECEIVED",
            lane: "CLIMAX",
            voice: "NOT_ACTOR",
            match: (f) => f.strikes >= 2,
          }),
          defineScenario({
            id: "afk-takeover",
            factType: "AFK_REPLACED",
            lane: "CLIMAX",
            voice: "ACTOR",
            match: () => true,
          }),
          defineScenario({
            id: "game-over",
            factType: "GAME_ENDED",
            lane: "CLIMAX",
            voice: "NOT_ACTOR",
            match: (f) => f.margin <= 20,
          }),
        ],
        catalog: {
          getLines: async () => [
            line("strike_2", "strike-warn"),
            line("afk_1", "afk-takeover"),
            line("gg_1", "game-over"),
          ],
        },
        memory: store,
        cooldownMs: 0,
        clock: () => 5_000,
        random: () => 0,
      }),
      store,
      lobbyDirectory: { getLobby: async () => currentLobby, invalidate },
      publish: async (channel, payload) => {
        published.push({ channel, payload });
      },
    });

    await worker.handleMessage(
      "channel:banana",
      JSON.stringify({ type: "system", playerId: 0, action: "strikes_2" }),
    );
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(JSON.parse(published[0].payload)).toMatchObject({
      lineId: "strike_2",
      params: { strikes: 2, max_strikes: 3 },
    });

    currentLobby = {
      lobbyId: "banana",
      maxStrikes: 3,
      players: [
        {
          id: 0,
          name: "Alex",
          difficulty: "Normal",
          isAfkReplacement: true,
          botTone: "Toxic",
        },
        { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Toxic" },
        { id: 2, name: "Elena", difficulty: null, isOnline: true },
      ],
    };
    await worker.handleMessage(
      "channel:banana",
      JSON.stringify({ type: "system", playerId: 0, action: "afk_replaced" }),
    );
    expect(invalidate).toHaveBeenCalledTimes(2);
    expect(JSON.parse(published[1].payload)).toMatchObject({
      playerId: 0,
      lineId: "afk_1",
    });

    currentLobby = lobby;
    await worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "LifecycleEvent",
        action: "GameEnded",
        fields: {
          playersIds: [0, 1],
          finalScores: {
            "0": [{ round: 1, bid: 1, score: 30 }],
            "1": [{ round: 1, bid: 0, score: 15 }],
          },
        },
      }),
    );
    expect(invalidate).toHaveBeenCalledTimes(3);
    expect(JSON.parse(published[2].payload)).toMatchObject({
      lineId: "gg_1",
      params: { margin: 15 },
    });
  });
});
