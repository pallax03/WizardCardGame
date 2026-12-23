import {
  createDialogueDirector,
  defineScenario,
  DialogueLineSchema,
  type LobbyContext,
} from "@wizard/bot-dialogue";
import { Redis } from "ioredis";
import { GenericContainer, type StartedTestContainer } from "testcontainers";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createRedisDialogueStore,
  DIALOGUE_TTL_SECONDS,
  dialogueKey,
} from "../src/adapters/redisDialogueStore.ts";
import { createDialogueWorker } from "../src/worker.ts";

describe("RedisDialogueStore & DialogueWorker (Testcontainers)", () => {
  let container: StartedTestContainer;
  let cmdClient: Redis;
  let subClient: Redis;

  beforeAll(async () => {
    container = await new GenericContainer("redis:7-alpine")
      .withExposedPorts(6379)
      .start();

    const host = container.getHost();
    const port = container.getMappedPort(6379);
    cmdClient = new Redis({ host, port, maxRetriesPerRequest: null });
    subClient = new Redis({ host, port, maxRetriesPerRequest: null });
  });

  afterAll(async () => {
    await Promise.allSettled([cmdClient?.quit(), subClient?.quit()]);
    await container?.stop();
  });

  it("persists memory and match under Redis Hash dialogue:<lobbyId> with 24h TTL", async () => {
    const store = createRedisDialogueStore(cmdClient);
    await store.save("lobby-ttl", {
      lastSpokenAt: 12_345,
      lastSpeakerBotId: 1,
      conceptLastSpokenAt: { "human-bold-bid": 12_345 },
      roundBudget: { round: 4, biddingBanter: 1, playingBanter: 2 },
      botTilt: { "1": 2 },
      botGrudge: { "1": { "0": 3 } },
      recentLineIds: ["line_1", "line_2"],
    });

    expect(await store.get("lobby-ttl")).toEqual({
      lastSpokenAt: 12_345,
      lastSpeakerBotId: 1,
      conceptLastSpokenAt: { "human-bold-bid": 12_345 },
      roundBudget: { round: 4, biddingBanter: 1, playingBanter: 2 },
      botTilt: { "1": 2 },
      botGrudge: { "1": { "0": 3 } },
      recentLineIds: ["line_1", "line_2"],
    });

    const key = dialogueKey("lobby-ttl");
    const ttl = await cmdClient.ttl(key);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(DIALOGUE_TTL_SECONDS);

    await store.resetForNewMatch("lobby-ttl");
    expect(await store.get("lobby-ttl")).toEqual({
      recentLineIds: ["line_1", "line_2"],
    });
  });

  it("survives worker restarts via Redis Hash match state and publishes BotMessage", async () => {
    const lobby: LobbyContext = {
      lobbyId: "live-lobby",
      players: [
        { id: 0, name: "Alex", difficulty: null, isOnline: true },
        { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Friendly" },
      ],
    };

    const highBidScenario = defineScenario({
      id: "high-bid",
      factType: "BID_PLACED",
      lane: "BANTER",
      voice: "NOT_ACTOR",
      match: (f) => f.bid >= 3,
    });

    const makeWorker = () => {
      const store = createRedisDialogueStore(cmdClient);
      return createDialogueWorker({
        director: createDialogueDirector({
          scenarios: [highBidScenario],
          catalog: {
            getLines: async () => [
              DialogueLineSchema.parse({
                lineId: "high_bid_friendly_1",
                scenarioId: "high-bid",
                tone: "Friendly",
                delivery: "public",
              }),
            ],
          },
          memory: store,
          clock: () => 20_000,
          random: () => 0,
        }),
        store,
        lobbyDirectory: {
          getLobby: async () => lobby,
          invalidate: () => {},
        },
        publish: async (channel, payload) => {
          await cmdClient.publish(channel, payload);
        },
      });
    };

    const workerBeforeRestart = makeWorker();
    const workerAfterRestart = makeWorker();

    await workerBeforeRestart.handleMessage(
      "channel:live-lobby",
      JSON.stringify({
        event: {
          type: "ProgressEvent",
          action: "RoundStarted",
          fields: { round: 4, trump: { type: "Absent" } },
        },
      }),
    );

    const received = new Promise<string>((resolve) => {
      subClient.on("pmessage", (_pattern, _channel, payload) => {
        if (payload.includes('"bot_message"')) resolve(payload);
      });
    });
    await subClient.psubscribe("channel:*");

    await workerAfterRestart.handleMessage(
      "channel:live-lobby",
      JSON.stringify({
        event: {
          type: "ActionEvent",
          action: "BidPlaced",
          playerId: 0,
          fields: { bid: 3 },
        },
      }),
    );

    const botPayload = JSON.parse(await received);
    expect(botPayload).toMatchObject({
      type: "bot_message",
      playerId: 1,
      lineId: "high_bid_friendly_1",
      tone: "Friendly",
      params: { actor: "Alex", bid: 3, round: 4 },
    });
  });
});
