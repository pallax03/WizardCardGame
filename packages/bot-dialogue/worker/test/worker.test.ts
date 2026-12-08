import {
  createDialogueDirector,
  DialogueRuleSchema,
  type LobbyContext,
  type LobbyMemoryState,
} from "@wizard/bot-dialogue";
import { describe, expect, it, vi } from "vitest";

import { createMatchState, type MatchState } from "../src/acl/state.ts";
import type { DialogueStore } from "../src/adapters/redisDialogueStore.ts";
import { outboundChannelFor } from "../src/channels.ts";
import { createDialogueWorker } from "../src/worker.ts";

class InMemoryDialogueStore implements DialogueStore {
  readonly memory = new Map<string, LobbyMemoryState>();
  readonly matches = new Map<string, MatchState>();
  resetCount = 0;

  async get(lobbyId: string) {
    return this.memory.get(lobbyId) ?? { recentLineIds: [] };
  }
  async save(lobbyId: string, state: LobbyMemoryState) {
    this.memory.set(lobbyId, state);
  }
  async resetForNewMatch(lobbyId: string) {
    this.resetCount += 1;
    const current = await this.get(lobbyId);
    this.memory.set(lobbyId, { recentLineIds: current.recentLineIds });
  }
  async getMatch(lobbyId: string) {
    return this.matches.get(lobbyId) ?? createMatchState();
  }
  async saveMatch(lobbyId: string, state: MatchState) {
    this.matches.set(lobbyId, state);
  }
  async clearMatch(lobbyId: string) {
    this.matches.delete(lobbyId);
  }
}

const wrapEvent = (event: Record<string, unknown>) => JSON.stringify({ event });

describe("DialogueWorker", () => {
  const lobby: LobbyContext = {
    lobbyId: "banana",
    players: [
      { id: 0, name: "Alex", difficulty: null, isOnline: true },
      { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Toxic" },
    ],
  };

  const rules = [
    DialogueRuleSchema.parse({
      id: "wizard-overtake",
      factType: "TRICK_ENDED",
      where: { "self.role": "ACTOR", "winningCard.type": "Wizard" },
      lines: [{ lineId: "wiz_dm_1", tone: "Toxic", delivery: "dm" }],
    }),
  ];

  it("publishes DM replies, drops private channels, and selectively invalidates cache", async () => {
    const store = new InMemoryDialogueStore();
    const published: Array<{ channel: string; payload: string }> = [];
    const invalidate = vi.fn();

    const worker = createDialogueWorker({
      director: createDialogueDirector({
        catalog: { getRules: async () => rules },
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
      JSON.stringify({
        type: "system",
        playerId: 0,
        action: "strikes_updated",
      }),
    );
    expect(invalidate).toHaveBeenCalledTimes(1);

    await worker.handleMessage(
      "channel:banana",
      JSON.stringify({
        type: "system",
        playerId: 1,
        action: "bot_tone_changed",
      }),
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
        catalog: {
          getRules: async () => [
            DialogueRuleSchema.parse({
              id: "any-bid",
              factType: "BID_PLACED",
              where: { "self.role": { $ne: "ACTOR" } },
              lines: [{ lineId: "bid_1", tone: "Toxic", delivery: "public" }],
            }),
          ],
        },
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
});
