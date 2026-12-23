import type { LobbyPlayer } from "@wizard/protocol";
import { describe, expect, it } from "vitest";

import {
  type ActiveTone,
  type AnyScenarioDef,
  type BidPlacedFact,
  type BotSpokeFact,
  type CardPlayedFact,
  createDialogueDirector,
  defineScenario,
  type Delivery,
  type DialogueLine,
  DialogueLineSchema,
  type GameEndedFact,
  type LobbyContext,
  type LobbyMemoryPort,
  type LobbyMemoryState,
  resolveMaxIntensity,
  type RoundEndedFact,
  type StrikeReceivedFact,
  type TrickEndedFact,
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

const line = (
  lineId: string,
  scenarioId: string,
  tone: ActiveTone = "Toxic",
  intensity = 1,
  delivery: Delivery = "public",
): DialogueLine =>
  DialogueLineSchema.parse({ lineId, scenarioId, tone, intensity, delivery });

const makeLobby = (players: LobbyPlayer[]): LobbyContext => ({
  lobbyId: "banana",
  players,
});

const basePlayers: LobbyPlayer[] = [
  { id: 0, name: "Alex", difficulty: null, isOnline: true },
  { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Toxic" },
];

const makeDirector = (opts: {
  lines: DialogueLine[];
  scenarios?: readonly AnyScenarioDef[];
  memory?: InMemoryLobbyMemory;
  cooldownMs?: number;
  conceptCooldownMs?: number;
  clock?: () => number;
  random?: () => number;
}) =>
  createDialogueDirector({
    catalog: { getLines: async () => opts.lines },
    memory: opts.memory ?? new InMemoryLobbyMemory(),
    ...(opts.scenarios ? { scenarios: opts.scenarios } : {}),
    ...(opts.cooldownMs !== undefined ? { cooldownMs: opts.cooldownMs } : {}),
    ...(opts.conceptCooldownMs !== undefined
      ? { conceptCooldownMs: opts.conceptCooldownMs }
      : {}),
    clock: opts.clock ?? (() => 10_000),
    random: opts.random ?? (() => 0),
  });

const trickScenario = defineScenario({
  id: "wizard-over-high-card",
  factType: "TRICK_ENDED",
  lane: "BANTER",
  voice: "ACTOR",
  match: (f) =>
    f.winningCard.type === "Wizard" &&
    f.target?.card.type === "Standard" &&
    f.target.card.rank >= 12,
});

const trickLines: DialogueLine[] = [
  line("wizard_toxic_1", "wizard-over-high-card", "Toxic", 1, "dm"),
  line("wizard_toxic_2", "wizard-over-high-card", "Toxic", 1, "dm"),
  line("wizard_friendly_1", "wizard-over-high-card", "Friendly", 1, "public"),
];

const trickFact = (targetId = 0, round = 3): TrickEndedFact => ({
  type: "TRICK_ENDED",
  actorId: 1,
  round,
  winnerTricksWon: 1,
  winningCard: { type: "Wizard", id: 1 },
  winningCardIsTrump: false,
  target: {
    playerId: targetId,
    card: { type: "Standard", rank: 13, color: "Red" },
    isTrump: false,
  },
});

const wizardSteal = (round: number): CardPlayedFact => ({
  type: "CARD_PLAYED",
  actorId: 0,
  round,
  trickNumber: 1,
  card: { type: "Wizard", id: 1 },
  isWinningCard: true,
  wizardCount: 1,
  target: {
    playerId: 1,
    card: { type: "Standard", rank: 13, color: "Red" },
    isTrump: false,
    bid: 2,
    tricksWon: 0,
  },
});

describe("DialogueDirector", () => {
  it("short-circuits when 0 humans are online or bot is Silent", async () => {
    const director = makeDirector({
      scenarios: [trickScenario],
      lines: trickLines,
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

  it("enforces global anti-collision cooldown and rematch-aware Shuffle Bag anti-repetition", async () => {
    let now = 10_000;
    const memory = new InMemoryLobbyMemory();
    const director = makeDirector({
      scenarios: [trickScenario],
      lines: trickLines,
      memory,
      cooldownMs: 3_500,
      clock: () => now,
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
    expect(
      (await director.react(trickFact(), makeLobby(basePlayers)))?.lineId,
    ).toBe("wizard_toxic_2");
  });

  it("blocks DM lines from leaking to public chat when target is offline or a bot", async () => {
    const offlineLobby = makeLobby([
      ...basePlayers,
      { id: 2, name: "Marco", difficulty: null, isOnline: false },
    ]);

    const withFallback = makeDirector({
      scenarios: [trickScenario],
      lines: [
        ...trickLines,
        line("wizard_toxic_public", "wizard-over-high-card"),
      ],
    });
    const res = await withFallback.react(trickFact(2), offlineLobby);
    expect(res?.lineId).toBe("wizard_toxic_public");
    expect(res?.destinationId).toBeUndefined();

    const dmOnly = makeDirector({
      scenarios: [trickScenario],
      lines: trickLines,
    });
    expect(await dmOnly.react(trickFact(2), offlineLobby)).toBeNull();
  });

  it("falls back to another active bot when the actor bot is Silent", async () => {
    const opponentScenario = defineScenario({
      id: "opponent-steal",
      factType: "TRICK_ENDED",
      lane: "BANTER",
      voice: "NOT_ACTOR",
      match: (f) => Boolean(f.target),
    });
    const director = makeDirector({
      scenarios: [opponentScenario],
      lines: [line("steal_1", "opponent-steal", "Friendly")],
    });

    const result = await director.react(
      trickFact(),
      makeLobby([
        { id: 0, name: "Alex", difficulty: null, isOnline: true },
        { id: 1, name: "SilentBot", difficulty: "Hard", botTone: "Silent" },
        { id: 2, name: "Bot-2", difficulty: "Hard", botTone: "Friendly" },
      ]),
    );
    expect(result).toMatchObject({ playerId: 2, lineId: "steal_1" });
  });

  it("does not consume cooldown when no scenario matches", async () => {
    const memory = new InMemoryLobbyMemory();
    const director = makeDirector({
      scenarios: [trickScenario],
      lines: trickLines,
      memory,
      cooldownMs: 3_500,
    });

    const jesterFact: TrickEndedFact = {
      type: "TRICK_ENDED",
      actorId: 1,
      round: 1,
      winnerTricksWon: 1,
      winningCard: { type: "Jester", id: 1 },
      winningCardIsTrump: false,
    };
    expect(await director.react(jesterFact, makeLobby(basePlayers))).toBeNull();
    expect((await memory.get("banana")).lastSpokenAt).toBeUndefined();
  });

  it("defaults AFK-replacement bots to Toxic and recycles exhausted lines", async () => {
    const memory = new InMemoryLobbyMemory();
    await memory.save("banana", {
      recentLineIds: ["wizard_toxic_1", "wizard_toxic_2"],
    });
    const director = makeDirector({
      scenarios: [trickScenario],
      lines: trickLines,
      memory,
    });

    const result = await director.react(
      trickFact(),
      makeLobby([
        { id: 0, name: "Alex", difficulty: null, isOnline: true },
        { id: 1, name: "AFK-Bot", difficulty: "Hard", isAfkReplacement: true },
      ]),
    );
    expect(result).toMatchObject({ tone: "Toxic", lineId: "wizard_toxic_1" });
  });

  it("enforces CLIMAX lane precedence over BANTER even with repeatPenalty", async () => {
    const memory = new InMemoryLobbyMemory();
    await memory.save("banana", { lastSpeakerBotId: 1, recentLineIds: [] });

    const director = makeDirector({
      scenarios: [
        defineScenario({
          id: "banter-target",
          factType: "TRICK_ENDED",
          lane: "BANTER",
          voice: "TARGET",
          match: () => true,
        }),
        defineScenario({
          id: "climax-spec",
          factType: "TRICK_ENDED",
          lane: "CLIMAX",
          voice: "NOT_TARGET",
          match: () => true,
        }),
      ],
      lines: [
        line("banter_1", "banter-target"),
        line("climax_1", "climax-spec"),
      ],
      memory,
    });

    const res = await director.react(
      trickFact(2),
      makeLobby([
        ...basePlayers,
        { id: 2, name: "Bot-2", difficulty: "Hard", botTone: "Toxic" },
      ]),
    );
    expect(res).toMatchObject({ lineId: "climax_1", playerId: 1 });
  });

  it("enforces independent per-concept cooldowns without blocking other concepts", async () => {
    let now = 10_000;
    const director = makeDirector({
      scenarios: [
        defineScenario({
          id: "concept-a",
          factType: "TRICK_ENDED",
          lane: "BANTER",
          voice: "ACTOR",
          match: (f) => f.winningCard.type === "Wizard",
        }),
        defineScenario({
          id: "concept-b",
          factType: "BID_PLACED",
          lane: "BANTER",
          voice: "NOT_ACTOR",
          match: () => true,
        }),
      ],
      lines: [line("a_1", "concept-a"), line("b_1", "concept-b")],
      cooldownMs: 3_500,
      conceptCooldownMs: 25_000,
      clock: () => now,
    });
    const bid: BidPlacedFact = {
      type: "BID_PLACED",
      actorId: 0,
      bid: 3,
      round: 3,
    };

    expect(
      (await director.react(trickFact(), makeLobby(basePlayers)))?.lineId,
    ).toBe("a_1");
    now = 14_000;
    expect(
      await director.react(trickFact(), makeLobby(basePlayers)),
    ).toBeNull();
    expect((await director.react(bid, makeLobby(basePlayers)))?.lineId).toBe(
      "b_1",
    );
    now = 36_000;
    expect(
      (await director.react(trickFact(0, 4), makeLobby(basePlayers)))?.lineId,
    ).toBe("a_1");
  });

  it("enforces Bidding (1) and Playing (2) banter budgets, resets per round, and guarantees CLIMAX/ROUND_ENDED/GAME_ENDED", async () => {
    let now = 10_000;
    const director = makeDirector({
      scenarios: [
        defineScenario({
          id: "bid-banter",
          factType: "BID_PLACED",
          lane: "BANTER",
          voice: "NOT_ACTOR",
          match: () => true,
        }),
        defineScenario({
          id: "play-1",
          factType: "TRICK_ENDED",
          lane: "BANTER",
          voice: "ACTOR",
          match: (f) => f.winningCard.type === "Wizard",
        }),
        defineScenario({
          id: "play-2",
          factType: "TRICK_ENDED",
          lane: "BANTER",
          voice: "ACTOR",
          match: (f) => f.winningCard.type === "Standard",
        }),
        defineScenario({
          id: "play-3",
          factType: "TRICK_ENDED",
          lane: "BANTER",
          voice: "ACTOR",
          match: (f) => f.winningCard.type === "Jester",
        }),
        defineScenario({
          id: "play-climax",
          factType: "TRICK_ENDED",
          lane: "CLIMAX",
          voice: "ACTOR",
          match: (f) => f.winnerTricksWon === 9,
        }),
        defineScenario({
          id: "round-end",
          factType: "ROUND_ENDED",
          lane: "CLIMAX",
          voice: "NOT_ACTOR",
          match: () => true,
        }),
        defineScenario({
          id: "game-end",
          factType: "GAME_ENDED",
          lane: "CLIMAX",
          voice: "SPECTATOR",
          match: () => true,
        }),
      ],
      lines: [
        line("bid_1", "bid-banter"),
        line("play_1", "play-1"),
        line("play_2", "play-2"),
        line("play_3", "play-3"),
        line("climax_1", "play-climax"),
        line("round_1", "round-end"),
        line("game_1", "game-end"),
      ],
      cooldownMs: 3_500,
      conceptCooldownMs: 0,
      clock: () => now,
    });

    const lobby = makeLobby(basePlayers);
    const bid = (round: number): BidPlacedFact => ({
      type: "BID_PLACED",
      actorId: 0,
      bid: round,
      round,
    });
    const mkTrick = (
      winningCard: TrickEndedFact["winningCard"],
      winnerTricksWon = 1,
    ): TrickEndedFact => ({
      type: "TRICK_ENDED",
      actorId: 1,
      round: 3,
      winnerTricksWon,
      winningCard,
      winningCardIsTrump: false,
    });

    expect((await director.react(bid(3), lobby))?.lineId).toBe("bid_1");
    now += 4_000;
    expect(await director.react(bid(3), lobby)).toBeNull();

    expect((await director.react(trickFact(0, 3), lobby))?.lineId).toBe(
      "play_1",
    );
    now += 4_000;
    expect(
      (
        await director.react(
          mkTrick({ type: "Standard", rank: 10, color: "Red" }),
          lobby,
        )
      )?.lineId,
    ).toBe("play_2");
    now += 4_000;
    expect(
      await director.react(mkTrick({ type: "Jester", id: 1 }), lobby),
    ).toBeNull();
    expect(
      (await director.react(mkTrick({ type: "Jester", id: 1 }, 9), lobby))
        ?.lineId,
    ).toBe("climax_1");

    // ROUND_ENDED bypasses global cooldownMs even +100ms after last line.
    now += 100;
    const roundFact: RoundEndedFact = {
      type: "ROUND_ENDED",
      round: 3,
      actorId: 0,
      topGain: 30,
      worstLoss: -20,
      bustedCount: 1,
      hitCount: 2,
    };
    expect((await director.react(roundFact, lobby))?.lineId).toBe("round_1");

    // Round 4 auto-resets budgets; GAME_ENDED bypasses cooldownMs too.
    now += 4_000;
    expect((await director.react(bid(4), lobby))?.lineId).toBe("bid_1");
    now += 100;
    const gameEnd: GameEndedFact = {
      type: "GAME_ENDED",
      actorId: 0,
      targetId: 2,
      winnerScore: 100,
      margin: 25,
    };
    expect((await director.react(gameEnd, lobby))?.lineId).toBe("game_1");
  });

  it("rotates speakers via lastSpeakerBotId on table-wide facts", async () => {
    const director = makeDirector({
      scenarios: [
        defineScenario({
          id: "round-end",
          factType: "ROUND_ENDED",
          lane: "CLIMAX",
          voice: "NOT_ACTOR",
          match: () => true,
        }),
      ],
      lines: [line("round_1", "round-end", "Friendly")],
      random: () => 0.5,
    });
    const twoBots = makeLobby([
      { id: 0, name: "Alex", difficulty: null, isOnline: true },
      { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Friendly" },
      { id: 2, name: "Bot-2", difficulty: "Hard", botTone: "Friendly" },
    ]);
    const roundFact: RoundEndedFact = {
      type: "ROUND_ENDED",
      round: 2,
      actorId: 0,
      topGain: 30,
      worstLoss: 0,
      bustedCount: 0,
      hitCount: 3,
    };

    expect((await director.react(roundFact, twoBots))?.playerId).toBe(1);
    expect((await director.react(roundFact, twoBots))?.playerId).toBe(2);
  });

  it("accumulates tilt & grudge silently when gated and resets pacing/emotion on rematch", async () => {
    let now = 10_000;
    const memory = new InMemoryLobbyMemory();
    const director = makeDirector({
      scenarios: [
        defineScenario({
          id: "victim-steal",
          factType: "TRICK_ENDED",
          lane: "BANTER",
          voice: "TARGET",
          match: (f) => Boolean(f.target),
        }),
      ],
      lines: [
        line("steal_calm", "victim-steal", "Toxic", 1),
        line("steal_mad", "victim-steal", "Toxic", 2),
        line("steal_fury", "victim-steal", "Toxic", 3),
      ],
      memory,
      cooldownMs: 3_500,
      conceptCooldownMs: 25_000,
      clock: () => now,
      random: () => 0.5,
    });
    const stolen: TrickEndedFact = {
      type: "TRICK_ENDED",
      actorId: 0,
      round: 5,
      trickNumber: 1,
      winnerTricksWon: 1,
      winningCard: { type: "Standard", rank: 13, color: "Blue" },
      winningCardIsTrump: true,
      target: {
        playerId: 1,
        card: { type: "Standard", rank: 13, color: "Red" },
        isTrump: false,
      },
    };

    expect((await director.react(stolen, makeLobby(basePlayers)))?.lineId).toBe(
      "steal_calm",
    );
    now = 11_000;
    expect(await director.react(stolen, makeLobby(basePlayers))).toBeNull();
    expect((await memory.get("banana")).botTilt?.["1"]).toBe(2);
    expect((await memory.get("banana")).botGrudge?.["1"]?.["0"]).toBe(2);

    now = 40_000;
    const third = await director.react(stolen, makeLobby(basePlayers));
    expect(third).toMatchObject({
      lineId: "steal_fury",
      params: { grudge_count: 3 },
    });

    await memory.resetForNewMatch("banana");
    expect(await memory.get("banana")).toEqual({
      recentLineIds: ["steal_calm", "steal_fury"],
    });
  });

  it("separates intensity axes: bot-robbed uses grudgeOnActor, strike-warning uses strikes, others use tilt", async () => {
    const memory = new InMemoryLobbyMemory();
    await memory.save("banana", {
      botTilt: { "1": 3 },
      botGrudge: { "1": { "0": 1 } },
      recentLineIds: [],
    });
    const tiltFact: TrickEndedFact = {
      type: "TRICK_ENDED",
      actorId: 0,
      round: 4,
      trickNumber: 1,
      winnerTricksWon: 1,
      winningCard: { type: "Standard", rank: 10, color: "Blue" },
      winningCardIsTrump: false,
    };
    const strikeFact: StrikeReceivedFact = {
      type: "STRIKE_RECEIVED",
      actorId: 0,
      strikes: 2,
      maxStrikes: 3,
    };

    expect(
      resolveMaxIntensity("bot-robbed", tiltFact, {
        tilt: 3,
        grudgeOnActor: 1,
      }),
    ).toBe(1);
    expect(
      resolveMaxIntensity("human-busted", tiltFact, {
        tilt: 1,
        grudgeOnActor: 3,
      }),
    ).toBe(1);
    expect(
      resolveMaxIntensity("strike-warning", strikeFact, {
        tilt: 0,
        grudgeOnActor: 0,
      }),
    ).toBe(2);

    const director = makeDirector({
      lines: [
        line("rob_1", "bot-robbed", "Toxic", 1),
        line("rob_3", "bot-robbed", "Toxic", 3),
      ],
      memory,
    });
    const nonWizRob: TrickEndedFact = {
      ...tiltFact,
      winningCard: { type: "Standard", rank: 13, color: "Red" },
      target: {
        playerId: 1,
        card: { type: "Standard", rank: 12, color: "Red" },
        isTrump: false,
        bid: 2,
        tricksWon: 0,
      },
    };
    expect(
      (await director.react(nonWizRob, makeLobby(basePlayers)))?.lineId,
    ).toBe("rob_1");
  });

  it("escalates strike warnings by strike count (1 -> 2)", async () => {
    const director = makeDirector({
      lines: [
        line("strike_1", "strike-warning", "Toxic", 1),
        line("strike_2", "strike-warning", "Toxic", 2),
      ],
    });
    const lobby = makeLobby(basePlayers);
    const strike = (strikes: number): StrikeReceivedFact => ({
      type: "STRIKE_RECEIVED",
      actorId: 0,
      strikes,
      maxStrikes: 3,
    });

    expect((await director.react(strike(1), lobby))?.lineId).toBe("strike_1");
    expect((await director.react(strike(2), lobby))?.lineId).toBe("strike_2");
  });

  it("escalates bot-robbed intensity 1 -> 2 -> 3 across repeated Wizard steals without double-counting TrickWon", async () => {
    let now = 10_000;
    const memory = new InMemoryLobbyMemory();
    const director = makeDirector({
      lines: [
        line("rob_1", "bot-robbed", "Toxic", 1),
        line("rob_2", "bot-robbed", "Toxic", 2),
        line("rob_3", "bot-robbed", "Toxic", 3),
      ],
      memory,
      cooldownMs: 3_500,
      conceptCooldownMs: 25_000,
      clock: () => now,
    });
    const lobby = makeLobby(basePlayers);

    expect((await director.react(wizardSteal(4), lobby))?.lineId).toBe("rob_1");
    await director.react(
      {
        type: "TRICK_ENDED",
        actorId: 0,
        round: 4,
        trickNumber: 1,
        winnerTricksWon: 1,
        winningCard: { type: "Wizard", id: 1 },
        winningCardIsTrump: false,
        target: wizardSteal(4).target,
      },
      lobby,
    );
    expect(await memory.get("banana")).toMatchObject({
      botTilt: { "1": 1 },
      botGrudge: { "1": { "0": 1 } },
      roundBudget: { round: 4, biddingBanter: 0, playingBanter: 1 },
    });

    now += 30_000;
    expect((await director.react(wizardSteal(5), lobby))?.lineId).toBe("rob_2");
    now += 30_000;
    const third = await director.react(wizardSteal(6), lobby);
    expect(third).toMatchObject({
      lineId: "rob_3",
      params: { grudge_count: 3 },
    });
  });

  it("prefers fresh primary scenario lines over sharedPool (Valve specificity) and falls back when exhausted", async () => {
    let now = 10_000;
    const memory = new InMemoryLobbyMemory();
    const director = makeDirector({
      lines: [
        line("shared_rage_1", "shared-rage"),
        line("specific_rob_1", "bot-robbed"),
      ],
      memory,
      cooldownMs: 3_500,
      conceptCooldownMs: 25_000,
      clock: () => now,
    });
    const lobby = makeLobby(basePlayers);

    expect((await director.react(wizardSteal(4), lobby))?.lineId).toBe(
      "specific_rob_1",
    );
    now += 30_000;
    expect((await director.react(wizardSteal(5), lobby))?.lineId).toBe(
      "shared_rage_1",
    );
    expect((await memory.get("banana")).recentLineIds).toEqual([
      "specific_rob_1",
      "shared_rage_1",
    ]);
  });

  it("resolves overlapping scenarios deterministically via first-match order without negative guards", async () => {
    const director = makeDirector({
      lines: [
        line("poison_1", "poisoned-zero"),
        line("busted_1", "human-busted"),
        line("close_1", "game-close"),
        line("standard_1", "game-standard"),
      ],
      random: () => 0.99,
    });
    const lobby = makeLobby(basePlayers);

    const poisonedZero: TrickEndedFact = {
      type: "TRICK_ENDED",
      actorId: 0,
      round: 4,
      trickNumber: 2,
      winnerBid: 0,
      winnerTricksWon: 1,
      winningCard: { type: "Standard", rank: 4, color: "Blue" },
      winningCardIsTrump: false,
    };
    expect((await director.react(poisonedZero, lobby))?.lineId).toBe(
      "poison_1",
    );

    const closeGame: GameEndedFact = {
      type: "GAME_ENDED",
      actorId: 0,
      targetId: 2,
      winnerScore: 100,
      margin: 10,
    };
    expect((await director.react(closeGame, lobby))?.lineId).toBe("close_1");
  });

  it("supports score-aware BOT_SPOKE bypass (bot-rank-roast) and updates lastSpokenAt + timestamp on commit", async () => {
    let now = 10_000;
    const memory = new InMemoryLobbyMemory();
    await memory.save("banana", {
      lastSpokenAt: 10_000,
      roundBudget: { round: 4, biddingBanter: 1, playingBanter: 2 },
      recentLineIds: [],
    });
    const catalog = {
      getLines: async () => [
        DialogueLineSchema.parse({
          lineId: "roast_1",
          scenarioId: "bot-rank-roast",
          tone: "Friendly",
          delivery: "public",
        }),
      ],
    };
    const threePlayers: LobbyPlayer[] = [
      { id: 0, name: "Alex", difficulty: null, isOnline: true },
      { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Friendly" },
      { id: 3, name: "Bot-3", difficulty: "Hard", botTone: "Toxic" },
    ];
    const trailingTaunt: BotSpokeFact = {
      type: "BOT_SPOKE",
      actorId: 3,
      tone: "Toxic",
      tilt: 2,
      scenarioId: "human-busted",
      lane: "BANTER",
      actorScore: 80,
      actorIsTrailing: true,
    };

    const director = createDialogueDirector({
      catalog,
      memory,
      cooldownMs: 3_500,
      clock: () => now,
      random: () => 0.1,
    });
    // Even +100ms after lastSpokenAt and with full phase budget, BOT_SPOKE bypasses both!
    now = 10_100;
    const decision = await director.reactWithDecision(
      trailingTaunt,
      makeLobby(threePlayers),
    );
    expect(decision?.scenarioId).toBe("bot-rank-roast");
    expect(decision?.message.playerId).toBe(1);
    expect(decision?.message.params).toMatchObject({
      actor: "Bot-3",
      actor_score: 80,
    });

    // Advance clock before commit() to verify timestamp and lastSpokenAt reflect actual publish time!
    now = 11_700;
    await decision!.commit();
    expect(decision?.message.timestamp).toBe(new Date(11_700).toISOString());
    expect((await memory.get("banana")).lastSpokenAt).toBe(11_700);
    expect((await memory.get("banana")).roundBudget).toEqual({
      round: 4,
      biddingBanter: 1,
      playingBanter: 2,
    });
  });
});
