import {
  createDialogueDirector,
  type DialogueLine,
  type LobbyContext,
} from "@wizard/bot-dialogue";
import { describe, expect, it } from "vitest";

import { createDialogueWorker } from "../src/worker.ts";
import { flush, InMemoryDialogueStore, line, wrapEvent } from "./helpers.ts";

const twoBotLobby: LobbyContext = {
  lobbyId: "banana",
  maxStrikes: 3,
  players: [
    { id: 0, name: "Alex", difficulty: null, isOnline: true, strikes: 1 },
    { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Toxic" },
    { id: 2, name: "Bot-2", difficulty: "Hard", botTone: "Friendly" },
  ],
};

function setupDelayedWorker(opts: {
  lines: DialogueLine[];
  lobby?: LobbyContext;
  directorRandom?: () => number;
}) {
  let now = 10_000;
  const store = new InMemoryDialogueStore();
  const published: Array<{ channel: string; payload: string }> = [];
  const scheduled: Array<{ fn: () => void; delayMs: number }> = [];
  const worker = createDialogueWorker({
    director: createDialogueDirector({
      catalog: { getLines: async () => opts.lines },
      memory: store,
      cooldownMs: 3_500,
      clock: () => now,
      random: opts.directorRandom ?? (() => 0.1),
    }),
    store,
    lobbyDirectory: {
      getLobby: async () => opts.lobby ?? twoBotLobby,
      invalidate: () => {},
    },
    humanDelay: true,
    antiCollisionMs: 3_500,
    clock: () => now,
    schedule: (fn, delayMs) => scheduled.push({ fn, delayMs }),
    random: () => 0,
    publish: async (channel, payload) => {
      published.push({ channel, payload });
    },
  });

  const fireNext = async (advanceMs: number) => {
    now += advanceMs;
    scheduled.shift()!.fn();
    await flush();
  };

  return {
    worker,
    store,
    published,
    scheduled,
    fireNext,
    advance: (ms: number) => {
      now += ms;
    },
    now: () => now,
  };
}

describe("DialogueWorker (human delay, deferred commit, epoch staleness & 1-hop chains)", () => {
  it("defers commit on cancelled strike, survives actionEpoch on bids, caps 1-hop BOT_SPOKE, and updates lastSpokenAt", async () => {
    const h = setupDelayedWorker({
      lines: [
        line("strike_1", "strike-warning"),
        line("bold_bid_1", "human-bold-bid"),
        line("robbed_1", "bot-robbed"),
        line("calm_1", "bot-calm-down", "Friendly"),
        line("busted_1", "human-busted"),
      ],
    });

    await h.worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ProgressEvent",
        action: "RoundStarted",
        fields: { round: 3, trump: { type: "Absent" } },
      }),
    );
    await h.worker.handleMessage(
      "channel:banana",
      JSON.stringify({ type: "system", playerId: 0, action: "strikes_1" }),
    );
    await h.worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ActionEvent",
        action: "BidPlaced",
        playerId: 0,
        fields: { bid: 3 },
      }),
    );
    expect(h.scheduled).toHaveLength(2);

    // Cancelled strike never burns lastSpokenAt; BID_PLACED survives subsequent CardPlayed.
    await h.fireNext(550);
    expect(h.published).toHaveLength(0);
    expect((await h.store.get("banana")).lastSpokenAt).toBeUndefined();

    const redKing = { type: "Standard", color: "Red", rank: 13 };
    await h.worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ActionEvent",
        action: "CardPlayed",
        playerId: 1,
        fields: { card: redKing, winningCard: redKing },
      }),
    );
    await h.fireNext(0);
    expect(JSON.parse(h.published[0].payload)).toMatchObject({
      lineId: "bold_bid_1",
      timestamp: new Date(h.now()).toISOString(),
    });

    // Wizard steal -> robbed_1 -> 1-hop calm_1 (1400ms) -> updates lastSpokenAt & caps depth=1.
    h.advance(5_000);
    h.published.length = 0;
    await h.store.save("banana", { botTilt: { "1": 1 }, recentLineIds: [] });

    const wiz = { type: "Wizard", id: 1 };
    await h.worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ActionEvent",
        action: "CardPlayed",
        playerId: 0,
        fields: { card: wiz, winningCard: wiz },
      }),
    );
    await h.fireNext(550);
    expect(JSON.parse(h.published[0].payload)).toMatchObject({
      playerId: 1,
      lineId: "robbed_1",
    });
    expect(h.scheduled).toHaveLength(1);
    expect(h.scheduled[0].delayMs).toBe(1_400);

    await h.fireNext(1_400);
    expect(JSON.parse(h.published[1].payload)).toMatchObject({
      playerId: 2,
      lineId: "calm_1",
      params: { bot_name: "Bot-2", actor: "Bot-1" },
    });
    expect(h.scheduled).toHaveLength(0);
    expect((await h.store.get("banana")).lastSpokenAt).toBe(h.now());
  });

  it("chains score-aware bot-rank-roast using public RoundScored totals", async () => {
    const store = new InMemoryDialogueStore();
    const published: string[] = [];
    const worker = createDialogueWorker({
      director: createDialogueDirector({
        catalog: {
          getLines: async () => [
            line("busted_1", "human-busted"),
            line("rank_roast_1", "bot-rank-roast", "Friendly"),
          ],
        },
        memory: store,
        cooldownMs: 0,
        clock: () => 10_000,
        random: () => 0,
      }),
      store,
      lobbyDirectory: {
        getLobby: async () => ({
          lobbyId: "banana",
          players: [
            { id: 0, name: "Alex", difficulty: null, isOnline: true },
            {
              id: 1,
              name: "Bot-1",
              difficulty: "Impossible",
              botTone: "Friendly",
            },
            { id: 3, name: "Bot-3", difficulty: "Hard", botTone: "Toxic" },
          ],
        }),
        invalidate: () => {},
      },
      publish: async (_channel, payload) => {
        published.push(payload);
      },
    });

    await worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ProgressEvent",
        action: "RoundScored",
        fields: {
          playersIds: [0, 1, 3],
          scoreboard: {
            "0": [{ round: 3, bid: 1, score: 100 }],
            "1": [{ round: 3, bid: 2, score: 120 }],
            "3": [{ round: 3, bid: 1, score: 80 }],
          },
        },
      }),
    );
    await worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ProgressEvent",
        action: "RoundStarted",
        fields: { round: 4, trump: { type: "Absent" } },
      }),
    );
    await worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ActionEvent",
        action: "BidPlaced",
        playerId: 0,
        fields: { bid: 1 },
      }),
    );
    const ten = { type: "Standard", color: "Red", rank: 10 };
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
        type: "ProgressEvent",
        action: "TrickWon",
        playerId: 0,
        fields: { tricksWon: 2, trickedCards: [ten] },
      }),
    );

    expect(published).toHaveLength(2);
    expect(JSON.parse(published[0])).toMatchObject({
      playerId: 3,
      lineId: "busted_1",
    });
    expect(JSON.parse(published[1])).toMatchObject({
      playerId: 1,
      lineId: "rank_roast_1",
      params: { bot_name: "Bot-1", actor: "Bot-3", actor_score: 80 },
    });
  });

  it("preserves synchronous end-of-round ROUND_ENDED across RoundStarted while cancelling stale BOT_SPOKE via publishEpoch", async () => {
    const h = setupDelayedWorker({
      lines: [
        line("robbed_1", "bot-robbed"),
        line("calm_1", "bot-calm-down", "Friendly"),
        line("disaster_1", "human-round-disaster", "Friendly"),
      ],
    });
    await h.store.save("banana", { botTilt: { "1": 2 }, recentLineIds: [] });

    const king = { type: "Standard", color: "Red", rank: 13 };
    const wiz = { type: "Wizard", id: 1 };
    await h.worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ProgressEvent",
        action: "RoundStarted",
        fields: { round: 3, trump: { type: "Absent" } },
      }),
    );
    await h.worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ActionEvent",
        action: "BidPlaced",
        playerId: 1,
        fields: { bid: 1 },
      }),
    );
    await h.worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ActionEvent",
        action: "CardPlayed",
        playerId: 1,
        fields: { card: king, winningCard: king },
      }),
    );
    // Synchronous batch: CardPlayed(Wizard) -> RoundScored -> RoundStarted(R4).
    await h.worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ActionEvent",
        action: "CardPlayed",
        playerId: 0,
        fields: { card: wiz, winningCard: wiz },
      }),
    );
    await h.worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ProgressEvent",
        action: "RoundScored",
        fields: {
          playersIds: [0, 1, 2],
          scoreboard: {
            "0": [{ round: 3, bid: 0, score: -40 }],
            "1": [{ round: 3, bid: 1, score: 30 }],
            "2": [{ round: 3, bid: 1, score: 30 }],
          },
        },
      }),
    );
    await h.worker.handleMessage(
      "channel:banana",
      wrapEvent({
        type: "ProgressEvent",
        action: "RoundStarted",
        fields: { round: 4, trump: { type: "Absent" } },
      }),
    );

    // 1. robbed_1 fires -> publishes & schedules calm_1 (BOT_SPOKE).
    await h.fireNext(550);
    expect(JSON.parse(h.published[0].payload)).toMatchObject({
      lineId: "robbed_1",
    });

    // 2. disaster_1 (ROUND_ENDED CLIMAX) survives RoundStarted & bypasses antiCollisionMs -> publishes & bumps publishEpoch!
    await h.fireNext(450);
    expect(JSON.parse(h.published[1].payload)).toMatchObject({
      lineId: "disaster_1",
    });

    // 3. calm_1 (stale BOT_SPOKE) is cancelled by publishEpoch so it never lands out-of-order!
    await h.fireNext(950);
    expect(h.published).toHaveLength(2);
  });
});
