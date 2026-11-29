import { describe, expect, it } from "vitest";

import {
  type DialogueCatalogPort,
  DialogueDirector,
  DialogueRuleSchema,
  type LobbyContext,
  type LobbyMemoryPort,
  type LobbyMemoryState,
  type ObjectiveFact,
} from "../src/index.ts";

class InMemoryLobbyMemory implements LobbyMemoryPort {
  private readonly store = new Map<string, LobbyMemoryState>();

  async get(lobbyId: string): Promise<LobbyMemoryState> {
    return this.store.get(lobbyId) ?? { recentLineIds: [] };
  }

  async save(lobbyId: string, state: LobbyMemoryState): Promise<void> {
    this.store.set(lobbyId, state);
  }

  async resetForNewMatch(lobbyId: string): Promise<void> {
    const current = await this.get(lobbyId);
    this.store.set(lobbyId, { recentLineIds: current.recentLineIds });
  }
}

const baseLobby: LobbyContext = {
  lobbyId: "banana",
  onlineHumanIds: [0],
  players: [
    { playerId: 0, name: "Alex", isBot: false },
    { playerId: 1, name: "Bot-1", isBot: true, botTone: "Toxic" },
  ],
};

const trickRule = DialogueRuleSchema.parse({
  id: "wizard-over-high-card",
  factType: "TRICK_ENDED",
  roleFilter: "BOT",
  where: {
    "winningCard.kind": "WIZARD",
    "target.card.rank": { $gte: 12 },
  },
  lines: [
    { lineId: "wizard_toxic_1", tone: "Toxic", delivery: "dm" },
    { lineId: "wizard_toxic_2", tone: "Toxic", delivery: "dm" },
    { lineId: "wizard_friendly_1", tone: "Friendly", delivery: "public" },
  ],
});

const trickFact: ObjectiveFact = {
  type: "TRICK_ENDED",
  lobbyId: "banana",
  actorId: 1,
  winningCard: { kind: "WIZARD" },
  target: {
    playerId: 0,
    card: { kind: "STANDARD", rank: 13, color: "Red", isTrump: false },
  },
};

describe("DialogueDirector", () => {
  it("short-circuits when 0 humans are online", async () => {
    const director = new DialogueDirector({
      catalog: { getRules: async () => [trickRule] },
      memory: new InMemoryLobbyMemory(),
      clock: () => 1_000,
      random: () => 0,
    });

    const result = await director.react(trickFact, {
      ...baseLobby,
      onlineHumanIds: [],
    });
    expect(result).toBeNull();
  });

  it("keeps Silent bot quiet", async () => {
    const director = new DialogueDirector({
      catalog: { getRules: async () => [trickRule] },
      memory: new InMemoryLobbyMemory(),
      clock: () => 1_000,
      random: () => 0,
    });

    const silentLobby: LobbyContext = {
      ...baseLobby,
      players: [
        { playerId: 0, name: "Alex", isBot: false },
        { playerId: 1, name: "Bot-1", isBot: true, botTone: "Silent" },
      ],
    };

    expect(await director.react(trickFact, silentLobby)).toBeNull();
  });

  it("enforces global lobby cooldown and rematch-aware anti-repetition", async () => {
    let now = 10_000;
    const memory = new InMemoryLobbyMemory();
    const catalog: DialogueCatalogPort = { getRules: async () => [trickRule] };
    const director = new DialogueDirector({
      catalog,
      memory,
      cooldownMs: 5_000,
      clock: () => now,
      random: () => 0,
    });

    const first = await director.react(trickFact, baseLobby);
    expect(first?.lineId).toBe("wizard_toxic_1");
    expect(first?.destinationId).toBe(0);
    expect(first?.params).toMatchObject({
      bot_name: "Bot-1",
      actor: "Bot-1",
      target: "Alex",
      winning_card_kind: "WIZARD",
      target_card_kind: "STANDARD",
      target_card_rank: 13,
      target_card_color: "Red",
    });

    // Within cooldown -> throttled
    now = 12_000;
    expect(await director.react(trickFact, baseLobby)).toBeNull();

    // Rematch clears cooldown while preserving recentLineIds
    await memory.resetForNewMatch("banana");
    const second = await director.react(trickFact, baseLobby);
    expect(second?.lineId).toBe("wizard_toxic_2");
  });

  it("enforces no-self-DM and falls back to public when target human is offline", async () => {
    const director = new DialogueDirector({
      catalog: { getRules: async () => [trickRule] },
      memory: new InMemoryLobbyMemory(),
      clock: () => 1_000,
      random: () => 0,
    });

    const selfTarget = await director.react(
      {
        ...trickFact,
        target: {
          playerId: 1,
          card: { kind: "STANDARD", rank: 13, color: "Red", isTrump: false },
        },
      },
      baseLobby,
    );
    expect(selfTarget?.destinationId).toBeUndefined();

    const offlineTarget = await director.react(
      {
        ...trickFact,
        target: {
          playerId: 2,
          card: { kind: "STANDARD", rank: 13, color: "Red", isTrump: false },
        },
      },
      {
        lobbyId: "banana",
        onlineHumanIds: [0],
        players: [
          { playerId: 0, name: "Alex", isBot: false },
          { playerId: 1, name: "Bot-1", isBot: true, botTone: "Toxic" },
          { playerId: 2, name: "Marco", isBot: false },
        ],
      },
    );
    expect(offlineTarget?.destinationId).toBeUndefined();
  });

  it("reacts to human BID_PLACED via the first active bot and populates bid params", async () => {
    const bidRule = DialogueRuleSchema.parse({
      id: "high-bid",
      factType: "BID_PLACED",
      roleFilter: "OPPONENT",
      where: { bid: { $gte: 3 } },
      lines: [{ lineId: "high_bid_1", tone: "Friendly", delivery: "public" }],
    });

    const director = new DialogueDirector({
      catalog: { getRules: async () => [bidRule] },
      memory: new InMemoryLobbyMemory(),
      clock: () => 2_000,
      random: () => 0,
    });

    const result = await director.react(
      {
        type: "BID_PLACED",
        lobbyId: "banana",
        actorId: 0,
        bid: 4,
        round: 4,
        totalBidsSoFar: 5,
        isLastBidder: true,
      },
      {
        lobbyId: "banana",
        onlineHumanIds: [0],
        players: [
          { playerId: 0, name: "Alex", isBot: false },
          { playerId: 1, name: "SilentBot", isBot: true, botTone: "Silent" },
          { playerId: 2, name: "Bot-2", isBot: true, botTone: "Friendly" },
        ],
      },
    );

    expect(result?.playerId).toBe(2);
    expect(result?.lineId).toBe("high_bid_1");
    expect(result?.params).toMatchObject({
      bot_name: "Bot-2",
      actor: "Alex",
      bid: 4,
      round: 4,
      total_bids_so_far: 5,
    });
  });

  it("returns null without consuming cooldown when no rule matches", async () => {
    const memory = new InMemoryLobbyMemory();
    const director = new DialogueDirector({
      catalog: { getRules: async () => [trickRule] },
      memory,
      cooldownMs: 5_000,
      clock: () => 10_000,
      random: () => 0,
    });

    const noMatch = await director.react(
      {
        type: "TRICK_ENDED",
        lobbyId: "banana",
        actorId: 1,
        winningCard: { kind: "JESTER" },
      },
      baseLobby,
    );
    expect(noMatch).toBeNull();
    expect((await memory.get("banana")).lastSpokenAt).toBeUndefined();
  });

  it("defaults AFK-replacement bots to Toxic and recycles lines once pool is exhausted", async () => {
    const memory = new InMemoryLobbyMemory();
    await memory.save("banana", {
      recentLineIds: ["wizard_toxic_1", "wizard_toxic_2"],
    });

    const director = new DialogueDirector({
      catalog: { getRules: async () => [trickRule] },
      memory,
      clock: () => 1_000,
      random: () => 0,
    });

    const result = await director.react(trickFact, {
      lobbyId: "banana",
      onlineHumanIds: [0],
      players: [
        { playerId: 0, name: "Alex", isBot: false },
        { playerId: 1, name: "AFK-Bot", isBot: true, isAfkReplacement: true },
      ],
    });

    expect(result?.tone).toBe("Toxic");
    expect(result?.lineId).toBe("wizard_toxic_1");
  });
});
