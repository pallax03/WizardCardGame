import type { LobbyPlayer } from "@wizard/protocol";
import { describe, expect, it } from "vitest";

import {
  bidPlacedFact,
  createDialogueDirector,
  DialogueRuleSchema,
  type LobbyContext,
  type LobbyMemoryPort,
  type LobbyMemoryState,
  trickEndedFact,
  trumpRevealedFact,
} from "../src/index.ts";

class InMemoryLobbyMemory implements LobbyMemoryPort {
  private readonly store = new Map<string, LobbyMemoryState>();
  async get(lobbyId: string) {
    return this.store.get(lobbyId) ?? { recentLineIds: [] };
  }
  async save(lobbyId: string, state: LobbyMemoryState) {
    this.store.set(lobbyId, state);
  }
  async resetForNewMatch(lobbyId: string) {
    const current = await this.get(lobbyId);
    this.store.set(lobbyId, { recentLineIds: current.recentLineIds });
  }
}

const makeLobby = (players: LobbyPlayer[]): LobbyContext => ({
  lobbyId: "banana",
  players,
});

const trickRule = DialogueRuleSchema.parse({
  id: "wizard-over-high-card",
  factType: "TRICK_ENDED",
  where: {
    "self.role": "ACTOR",
    "winningCard.type": "Wizard",
    "target.card.rank": { $gte: 12 },
  },
  lines: [
    { lineId: "wizard_toxic_1", tone: "Toxic", delivery: "dm" },
    { lineId: "wizard_toxic_2", tone: "Toxic", delivery: "dm" },
    { lineId: "wizard_friendly_1", tone: "Friendly", delivery: "public" },
  ],
});

const trickFact = (targetId = 0) =>
  trickEndedFact.create({
    lobbyId: "banana",
    actorId: 1,
    round: 3,
    winnerTricksWon: 1,
    winningCard: { type: "Wizard", id: 1 },
    winningCardIsTrump: false,
    target: {
      playerId: targetId,
      card: { type: "Standard", rank: 13, color: "Red" },
      isTrump: false,
    },
  })!;

const basePlayers: LobbyPlayer[] = [
  { id: 0, name: "Alex", difficulty: null, isOnline: true },
  { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Toxic" },
];

describe("DialogueDirector", () => {
  it("short-circuits when 0 humans are online or bot is Silent", async () => {
    const director = createDialogueDirector({
      catalog: { getRules: async () => [trickRule] },
      memory: new InMemoryLobbyMemory(),
      clock: () => 1_000,
      random: () => 0,
    });

    expect(
      await director.react(
        trickFact(),
        makeLobby([
          { id: 0, name: "Alex", difficulty: null, isOnline: false },
          { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Toxic" },
        ]),
      ),
    ).toBeNull();

    expect(
      await director.react(
        trickFact(),
        makeLobby([
          { id: 0, name: "Alex", difficulty: null, isOnline: true },
          { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Silent" },
        ]),
      ),
    ).toBeNull();
  });

  it("enforces global cooldown and rematch-aware anti-repetition", async () => {
    let now = 10_000;
    const memory = new InMemoryLobbyMemory();
    const director = createDialogueDirector({
      catalog: { getRules: async () => [trickRule] },
      memory,
      cooldownMs: 5_000,
      clock: () => now,
      random: () => 0,
    });

    const first = await director.react(trickFact(), makeLobby(basePlayers));
    expect(first).toMatchObject({
      lineId: "wizard_toxic_1",
      destinationId: 0,
      params: {
        bot_name: "Bot-1",
        actor: "Bot-1",
        target: "Alex",
        winning_card_kind: "WIZARD",
        target_card_kind: "STANDARD",
        target_card_rank: 13,
        target_card_color: "Red",
      },
    });

    now = 12_000;
    expect(
      await director.react(trickFact(), makeLobby(basePlayers)),
    ).toBeNull();

    await memory.resetForNewMatch("banana");
    const second = await director.react(trickFact(), makeLobby(basePlayers));
    expect(second?.lineId).toBe("wizard_toxic_2");
  });

  it("falls back to public when DM target is offline", async () => {
    const director = createDialogueDirector({
      catalog: { getRules: async () => [trickRule] },
      memory: new InMemoryLobbyMemory(),
      clock: () => 1_000,
      random: () => 0,
    });

    const offline = await director.react(
      trickFact(2),
      makeLobby([
        ...basePlayers,
        { id: 2, name: "Marco", difficulty: null, isOnline: false },
      ]),
    );
    expect(offline?.destinationId).toBeUndefined();
  });

  it("falls back to another active bot when the actor bot is Silent", async () => {
    const opponentRule = DialogueRuleSchema.parse({
      id: "opponent-steal",
      factType: "TRICK_ENDED",
      where: { "self.role": { $ne: "ACTOR" }, isSteal: true },
      lines: [{ lineId: "steal_1", tone: "Friendly", delivery: "public" }],
    });

    const director = createDialogueDirector({
      catalog: { getRules: async () => [opponentRule] },
      memory: new InMemoryLobbyMemory(),
      clock: () => 1_000,
      random: () => 0,
    });

    const result = await director.react(
      trickFact(),
      makeLobby([
        { id: 0, name: "Alex", difficulty: null, isOnline: true },
        {
          id: 1,
          name: "SilentActorBot",
          difficulty: "Hard",
          botTone: "Silent",
        },
        { id: 2, name: "Bot-2", difficulty: "Hard", botTone: "Friendly" },
      ]),
    );
    expect(result?.playerId).toBe(2);
    expect(result?.lineId).toBe("steal_1");
  });

  it("does not consume cooldown when no rule matches", async () => {
    const memory = new InMemoryLobbyMemory();
    const director = createDialogueDirector({
      catalog: { getRules: async () => [trickRule] },
      memory,
      cooldownMs: 5_000,
      clock: () => 10_000,
      random: () => 0,
    });

    const jesterFact = trickEndedFact.create({
      lobbyId: "banana",
      actorId: 1,
      round: 1,
      winnerTricksWon: 1,
      winningCard: { type: "Jester", id: 1 },
      winningCardIsTrump: false,
    })!;
    expect(await director.react(jesterFact, makeLobby(basePlayers))).toBeNull();
    expect((await memory.get("banana")).lastSpokenAt).toBeUndefined();
  });

  it("defaults AFK-replacement bots to Toxic and recycles exhausted lines", async () => {
    const memory = new InMemoryLobbyMemory();
    await memory.save("banana", {
      recentLineIds: ["wizard_toxic_1", "wizard_toxic_2"],
    });
    const director = createDialogueDirector({
      catalog: { getRules: async () => [trickRule] },
      memory,
      clock: () => 1_000,
      random: () => 0,
    });

    const result = await director.react(
      trickFact(),
      makeLobby([
        { id: 0, name: "Alex", difficulty: null, isOnline: true },
        { id: 1, name: "AFK-Bot", difficulty: "Hard", isAfkReplacement: true },
      ]),
    );
    expect(result?.tone).toBe("Toxic");
    expect(result?.lineId).toBe("wizard_toxic_1");
  });

  it("populates BID_PLACED params for client rendering", async () => {
    const bidRule = DialogueRuleSchema.parse({
      id: "high-bid",
      factType: "BID_PLACED",
      where: { "self.role": { $ne: "ACTOR" }, bidRatio: { $gte: 0.6 } },
      lines: [{ lineId: "high_bid_1", tone: "Friendly", delivery: "public" }],
    });
    const director = createDialogueDirector({
      catalog: { getRules: async () => [bidRule] },
      memory: new InMemoryLobbyMemory(),
      clock: () => 2_000,
      random: () => 0,
    });

    const result = await director.react(
      bidPlacedFact.create({
        lobbyId: "banana",
        actorId: 0,
        bid: 4,
        round: 4,
        totalBidsSoFar: 5,
        isLastBidder: true,
        isHighestBidSoFar: true,
      })!,
      makeLobby([
        { id: 0, name: "Alex", difficulty: null, isOnline: true },
        { id: 2, name: "Bot-2", difficulty: "Hard", botTone: "Friendly" },
      ]),
    );
    expect(result?.params).toMatchObject({
      bot_name: "Bot-2",
      actor: "Alex",
      bid: 4,
      round: 4,
      total_bids_so_far: 5,
    });
  });

  it("prefers more specific rules over earlier generic rules and tie-breaks randomly", async () => {
    const genericRule = DialogueRuleSchema.parse({
      id: "aaa-generic-trick",
      factType: "TRICK_ENDED",
      where: { "self.role": "ACTOR" },
      lines: [{ lineId: "generic_1", tone: "Toxic", delivery: "public" }],
    });
    const specificRuleA = DialogueRuleSchema.parse({
      id: "zzz-wizard-over-high-a",
      factType: "TRICK_ENDED",
      where: {
        "self.role": "ACTOR",
        "winningCard.type": "Wizard",
        "target.card.rank": { $gte: 12 },
      },
      lines: [{ lineId: "specific_a", tone: "Toxic", delivery: "dm" }],
    });
    const specificRuleB = DialogueRuleSchema.parse({
      id: "zzz-wizard-over-high-b",
      factType: "TRICK_ENDED",
      where: {
        "self.role": "ACTOR",
        "winningCard.type": "Wizard",
        "target.card.rank": { $gte: 12 },
      },
      lines: [{ lineId: "specific_b", tone: "Toxic", delivery: "dm" }],
    });

    const directorFirst = createDialogueDirector({
      catalog: {
        getRules: async () => [genericRule, specificRuleA, specificRuleB],
      },
      memory: new InMemoryLobbyMemory(),
      clock: () => 5_000,
      random: () => 0.1,
    });
    const firstRes = await directorFirst.react(
      trickFact(),
      makeLobby(basePlayers),
    );
    expect(firstRes?.lineId).toBe("specific_a");

    const directorSecond = createDialogueDirector({
      catalog: {
        getRules: async () => [genericRule, specificRuleA, specificRuleB],
      },
      memory: new InMemoryLobbyMemory(),
      clock: () => 5_000,
      random: () => 0.9,
    });
    const secondRes = await directorSecond.react(
      trickFact(),
      makeLobby(basePlayers),
    );
    expect(secondRes?.lineId).toBe("specific_b");
  });

  it("allows spectator bots to react to actor-less NO_TRUMP TRUMP_REVEALED facts", async () => {
    const noTrumpRule = DialogueRuleSchema.parse({
      id: "no-trump",
      factType: "TRUMP_REVEALED",
      where: { kind: "NO_TRUMP" },
      lines: [{ lineId: "no_trump_1", tone: "Friendly", delivery: "public" }],
    });
    const director = createDialogueDirector({
      catalog: { getRules: async () => [noTrumpRule] },
      memory: new InMemoryLobbyMemory(),
      clock: () => 3_000,
      random: () => 0,
    });

    const result = await director.react(
      trumpRevealedFact.create({
        lobbyId: "banana",
        round: 4,
        kind: "NO_TRUMP",
      })!,
      makeLobby([
        { id: 0, name: "Alex", difficulty: null, isOnline: true },
        { id: 1, name: "Bot-1", difficulty: "Normal", botTone: "Friendly" },
      ]),
    );
    expect(result?.lineId).toBe("no_trump_1");
    expect(result?.destinationId).toBeUndefined();
    expect(result?.params).toEqual({ bot_name: "Bot-1", round: 4 });
  });
});
