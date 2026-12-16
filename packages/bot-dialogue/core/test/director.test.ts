import type { LobbyPlayer } from "@wizard/protocol";
import { describe, expect, it } from "vitest";

import {
  type BidPlacedFact,
  type CardPlayedFact,
  createDialogueDirector,
  defineScenario,
  type DialogueLine,
  DialogueLineSchema,
  type GameEndedFact,
  type LobbyContext,
  type LobbyMemoryPort,
  type LobbyMemoryState,
  type RoundEndedFact,
  type TrickEndedFact,
} from "../src/index.ts";

const makeBid = (
  o: Partial<BidPlacedFact> & Pick<BidPlacedFact, "actorId" | "bid" | "round">,
): BidPlacedFact => ({
  type: "BID_PLACED",
  bidsBefore: 0,
  totalBidsSoFar: o.bid,
  isLastBidder: false,
  isHighestBidSoFar: false,
  bidsByPlayer: { [String(o.actorId)]: o.bid },
  ...o,
});

const makeCard = (
  o: Partial<CardPlayedFact> &
    Pick<CardPlayedFact, "actorId" | "round" | "card" | "isWinningCard">,
): CardPlayedFact => ({
  type: "CARD_PLAYED",
  trickNumber: 1,
  isLastCard: false,
  wizardCount: 1,
  actorWizardsWon: 1,
  actorTricksWon: 0,
  ...o,
});

const makeTrick = (
  o: Partial<TrickEndedFact> &
    Pick<
      TrickEndedFact,
      "actorId" | "round" | "winnerTricksWon" | "winningCard"
    >,
): TrickEndedFact => ({
  type: "TRICK_ENDED",
  wonOnLastCard: false,
  winningCardIsTrump: false,
  othersStillNeedTricks: false,
  otherBustedCount: 0,
  ...o,
});

const makeRound = (
  o: Partial<RoundEndedFact> &
    Pick<RoundEndedFact, "round" | "actorId" | "topGain" | "worstLoss">,
): RoundEndedFact => ({
  type: "ROUND_ENDED",
  bustedCount: 0,
  hitCount: 2,
  allBusted: false,
  leaderId: o.actorId,
  leaderScore: 100,
  ...o,
});

const makeGame = (
  o: Partial<GameEndedFact> &
    Pick<GameEndedFact, "actorId" | "winnerScore" | "lastScore" | "margin">,
): GameEndedFact => ({
  type: "GAME_ENDED",
  ...o,
});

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

const line = (
  lineId: string,
  scenarioId: string,
  opts: Partial<Omit<DialogueLine, "lineId" | "scenarioIds">> = {},
): DialogueLine =>
  DialogueLineSchema.parse({
    lineId,
    scenarioId,
    tone: opts.tone ?? "Toxic",
    intensity: opts.intensity ?? 1,
    delivery: opts.delivery ?? "public",
  });

const wizardScenario = defineScenario({
  id: "wizard-over-high-card",
  factType: "TRICK_ENDED",
  tier: "NOTABLE",
  voice: "ACTOR",
  match: (f, ctx) =>
    ctx.role === "ACTOR" &&
    f.winningCard.type === "Wizard" &&
    f.target?.card.type === "Standard" &&
    f.target.card.rank >= 12,
});

const trickFact = (targetId = 0) =>
  makeTrick({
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
  });

const basePlayers: LobbyPlayer[] = [
  { id: 0, name: "Alex", difficulty: null, isOnline: true },
  { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Toxic" },
];

describe("DialogueDirector", () => {
  it("short-circuits when 0 humans are online or bot is Silent", async () => {
    const director = createDialogueDirector({
      scenarios: [wizardScenario],
      catalog: {
        getLines: async () => [
          line("wizard_toxic_1", "wizard-over-high-card", { delivery: "dm" }),
        ],
      },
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
      scenarios: [wizardScenario],
      catalog: {
        getLines: async () => [
          line("wizard_toxic_1", "wizard-over-high-card", { delivery: "dm" }),
          line("wizard_toxic_2", "wizard-over-high-card", { delivery: "dm" }),
        ],
      },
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

  it("skips DM-only lines when target is a bot or offline human and picks public instead", async () => {
    const dmOnlyDirector = createDialogueDirector({
      scenarios: [wizardScenario],
      catalog: {
        getLines: async () => [
          line("wizard_dm", "wizard-over-high-card", { delivery: "dm" }),
        ],
      },
      memory: new InMemoryLobbyMemory(),
      clock: () => 1_000,
      random: () => 0,
    });

    expect(
      await dmOnlyDirector.react(
        trickFact(2),
        makeLobby([
          ...basePlayers,
          { id: 2, name: "Marco", difficulty: null, isOnline: false },
        ]),
      ),
    ).toBeNull();

    expect(
      await dmOnlyDirector.react(
        trickFact(2),
        makeLobby([
          ...basePlayers,
          { id: 2, name: "Bot-2", difficulty: "Hard", botTone: "Friendly" },
        ]),
      ),
    ).toBeNull();

    const mixedDirector = createDialogueDirector({
      scenarios: [wizardScenario],
      catalog: {
        getLines: async () => [
          line("dm_only", "wizard-over-high-card", { delivery: "dm" }),
          line("public_fallback", "wizard-over-high-card"),
        ],
      },
      memory: new InMemoryLobbyMemory(),
      clock: () => 1_000,
      random: () => 0,
    });
    const picked = await mixedDirector.react(
      trickFact(2),
      makeLobby([
        ...basePlayers,
        { id: 2, name: "Bot-2", difficulty: "Hard", botTone: "Friendly" },
      ]),
    );
    expect(picked?.lineId).toBe("public_fallback");
    expect(picked?.destinationId).toBeUndefined();
  });

  it("falls back to another active bot when the actor bot is Silent", async () => {
    const opponentScenario = defineScenario({
      id: "opponent-steal",
      factType: "TRICK_ENDED",
      tier: "NOTABLE",
      voice: "NOT_ACTOR",
      match: (_f, ctx) => ctx.role !== "ACTOR",
    });

    const director = createDialogueDirector({
      scenarios: [opponentScenario],
      catalog: {
        getLines: async () => [
          line("steal_1", "opponent-steal", { tone: "Friendly" }),
        ],
      },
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

  it("does not consume cooldown when no scenario matches", async () => {
    const memory = new InMemoryLobbyMemory();
    const director = createDialogueDirector({
      scenarios: [wizardScenario],
      catalog: {
        getLines: async () => [line("wizard_toxic_1", "wizard-over-high-card")],
      },
      memory,
      cooldownMs: 5_000,
      clock: () => 10_000,
      random: () => 0,
    });

    const jesterFact = makeTrick({
      actorId: 1,
      round: 1,
      winnerTricksWon: 1,
      winningCard: { type: "Jester", id: 1 },
      winningCardIsTrump: false,
    });
    expect(await director.react(jesterFact, makeLobby(basePlayers))).toBeNull();
    expect((await memory.get("banana")).lastSpokenAt).toBeUndefined();
  });

  it("defaults AFK-replacement bots to Toxic and supports multi-scenario shared lines", async () => {
    const memory = new InMemoryLobbyMemory();
    await memory.save("banana", {
      recentLineIds: ["shared_toxic_1"],
    });
    const director = createDialogueDirector({
      scenarios: [wizardScenario],
      catalog: {
        getLines: async () => [
          line("shared_toxic_1", "wizard-over-high-card"),
          line("shared_toxic_2", "wizard-over-high-card"),
        ],
      },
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
    expect(result?.lineId).toBe("shared_toxic_2");
  });

  it("paces non-climax lines by discrete tricks (turn-timer-invariant) while letting climax and GAME_ENDED pass", async () => {
    let now = 10_000;
    const normalScenario = defineScenario({
      id: "normal-bid",
      factType: "BID_PLACED",
      tier: "BANTER",
      voice: "NOT_ACTOR",
      match: (_f, ctx) => ctx.role !== "ACTOR",
    });
    const climaxScenario = defineScenario({
      id: "climax-clash",
      factType: "TRICK_ENDED",
      tier: "CLIMAX",
      voice: "NOT_ACTOR",
      match: (f) => f.winningCard.type === "Jester",
    });
    const gameEndScenario = defineScenario({
      id: "finale",
      factType: "GAME_ENDED",
      tier: "CLIMAX",
      voice: "SPECTATOR",
      match: () => true,
    });

    const director = createDialogueDirector({
      scenarios: [normalScenario, climaxScenario, gameEndScenario],
      catalog: {
        getLines: async () => [
          line("normal_bid_1", "normal-bid"),
          line("climax_clash_1", "climax-clash"),
          line("gg_1", "finale"),
        ],
      },
      memory: new InMemoryLobbyMemory(),
      cooldownMs: 3_500,
      minTricksBetweenLines: 3,
      clock: () => now,
      random: () => 0.5,
    });

    const bid = makeBid({
      actorId: 0,
      bid: 2,
      round: 3,
      totalBidsSoFar: 2,
      isLastBidder: false,
      isHighestBidSoFar: true,
    });
    const quietTrick = makeTrick({
      actorId: 0,
      round: 3,
      winnerTricksWon: 1,
      winningCard: { type: "Standard", rank: 9, color: "Blue" },
      winningCardIsTrump: false,
    });
    const wizardClash = makeTrick({
      actorId: 0,
      round: 3,
      winnerTricksWon: 2,
      winningCard: { type: "Jester", id: 1 },
      winningCardIsTrump: false,
    });

    expect((await director.react(bid, makeLobby(basePlayers)))?.lineId).toBe(
      "normal_bid_1",
    );

    now = 310_000;
    expect(await director.react(bid, makeLobby(basePlayers))).toBeNull();

    expect(
      (await director.react(wizardClash, makeLobby(basePlayers)))?.lineId,
    ).toBe("climax_clash_1");

    now = 320_000;
    await director.react(quietTrick, makeLobby(basePlayers));
    await director.react(quietTrick, makeLobby(basePlayers));
    expect(await director.react(bid, makeLobby(basePlayers))).toBeNull();

    await director.react(quietTrick, makeLobby(basePlayers));
    now = 330_000;
    expect((await director.react(bid, makeLobby(basePlayers)))?.lineId).toBe(
      "normal_bid_1",
    );

    now = 330_100;
    const ended = makeGame({
      actorId: 0,
      targetId: 99,
      winnerScore: 120,
      lastScore: 90,
      margin: 30,
    });
    expect((await director.react(ended, makeLobby(basePlayers)))?.lineId).toBe(
      "gg_1",
    );
  });

  it("rotates speakers via lastSpeakerBotId on table-wide facts", async () => {
    let now = 10_000;
    const roundScenario = defineScenario({
      id: "round-end",
      factType: "ROUND_ENDED",
      tier: "CLIMAX",
      voice: "ANY",
      match: () => true,
    });
    const twoBots: LobbyPlayer[] = [
      { id: 0, name: "Alex", difficulty: null, isOnline: true },
      { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Friendly" },
      { id: 2, name: "Bot-2", difficulty: "Hard", botTone: "Friendly" },
    ];
    const roundFact = makeRound({
      round: 2,
      actorId: 0,
      topGain: 30,
      worstLoss: 0,
      bustedCount: 0,
      hitCount: 3,
      allBusted: false,
      leaderId: 0,
      leaderScore: 50,
    });

    const director = createDialogueDirector({
      scenarios: [roundScenario],
      catalog: {
        getLines: async () => [
          line("round_1", "round-end", { tone: "Friendly" }),
        ],
      },
      memory: new InMemoryLobbyMemory(),
      cooldownMs: 3_500,
      clock: () => now,
      random: () => 0.5,
    });

    const first = await director.react(roundFact, makeLobby(twoBots));
    expect(first?.playerId).toBe(1);

    now = 20_000;
    const second = await director.react(roundFact, makeLobby(twoBots));
    expect(second?.playerId).toBe(2);
  });

  it("starts at intensity 1 on first steal, escalates to 2 and 3, fires nemesis, cools on ROUND_ENDED, and resets on rematch", async () => {
    let now = 10_000;
    const memory = new InMemoryLobbyMemory();
    const director = createDialogueDirector({
      catalog: {
        getLines: async () => [
          line("steal_calm", "bot-robbed", { intensity: 1 }),
          line("steal_mad", "bot-robbed", { intensity: 2 }),
          line("steal_fury", "bot-robbed", { intensity: 3 }),
          line("nemesis_3", "bot-nemesis", { intensity: 3 }),
        ],
      },
      memory,
      cooldownMs: 3_500,
      clock: () => now,
      random: () => 0.5,
    });

    const stolenByWizard = makeCard({
      actorId: 0,
      round: 5,
      trickNumber: 1,
      isLastCard: false,
      card: { type: "Wizard", id: 1 },
      isWinningCard: true,
      wizardCount: 1,
      actorWizardsWon: 1,
      actorTricksWon: 0,
      target: {
        playerId: 1,
        card: { type: "Standard", rank: 13, color: "Red" },
        isTrump: false,
      },
    });
    const matchingTrickEnd = makeTrick({
      actorId: 0,
      round: 5,
      winnerTricksWon: 1,
      winningCard: { type: "Wizard", id: 1 },
      winningCardIsTrump: false,
      target: {
        playerId: 1,
        card: { type: "Standard", rank: 13, color: "Red" },
        isTrump: false,
      },
    });

    const first = await director.react(stolenByWizard, makeLobby(basePlayers));
    expect(first?.lineId).toBe("steal_calm");
    // TrickWon for the same Wizard steal must NOT double-increment tilt/grudge.
    expect(
      await director.react(matchingTrickEnd, makeLobby(basePlayers)),
    ).toBeNull();
    expect((await memory.get("banana")).botTilt?.["1"]).toBe(1);
    expect((await memory.get("banana")).botGrudge?.["1"]?.["0"]).toBe(1);

    now = 11_000;
    expect(
      await director.react(stolenByWizard, makeLobby(basePlayers)),
    ).toBeNull();
    expect((await memory.get("banana")).botTilt?.["1"]).toBe(2);
    expect((await memory.get("banana")).botGrudge?.["1"]?.["0"]).toBe(2);

    now = 20_000;
    const third = await director.react(stolenByWizard, makeLobby(basePlayers));
    expect(third?.lineId).toBe("nemesis_3");
    expect(third?.params.grudge_count).toBe(3);

    const exactHit = makeTrick({
      actorId: 1,
      round: 5,
      winnerBid: 2,
      winnerTricksWon: 2,
      winningCard: { type: "Standard", rank: 10, color: "Blue" },
      winningCardIsTrump: false,
    });
    await director.react(exactHit, makeLobby(basePlayers));
    expect((await memory.get("banana")).botTilt?.["1"]).toBe(3);

    const positiveRound = makeRound({
      round: 5,
      actorId: 1,
      topGain: 30,
      worstLoss: 0,
      bustedCount: 0,
      hitCount: 2,
      allBusted: false,
      leaderId: 1,
      leaderScore: 80,
    });
    await director.react(positiveRound, makeLobby(basePlayers));
    expect((await memory.get("banana")).botTilt?.["1"]).toBe(2);

    // Bystander bot keeps its tilt on ROUND_ENDED when another player wins the round.
    const otherWonRound = makeRound({
      round: 6,
      actorId: 0,
      topGain: 30,
      worstLoss: 0,
      bustedCount: 0,
      hitCount: 2,
      allBusted: false,
      leaderId: 0,
      leaderScore: 110,
    });
    await director.react(otherWonRound, makeLobby(basePlayers));
    expect((await memory.get("banana")).botTilt?.["1"]).toBe(2);

    const r1Bust = makeTrick({
      actorId: 1,
      round: 1,
      winnerBid: 0,
      winnerTricksWon: 1,
      winningCard: { type: "Standard", rank: 9, color: "Red" },
      winningCardIsTrump: false,
    });
    const r3Bust = makeTrick({
      actorId: 1,
      round: 3,
      winnerBid: 0,
      winnerTricksWon: 1,
      winningCard: { type: "Standard", rank: 9, color: "Red" },
      winningCardIsTrump: false,
    });
    await memory.resetForNewMatch("banana");
    await director.react(r1Bust, makeLobby(basePlayers));
    expect((await memory.get("banana")).botTilt?.["1"]).toBeUndefined();
    await director.react(r3Bust, makeLobby(basePlayers));
    expect((await memory.get("banana")).botTilt?.["1"]).toBe(1);

    await memory.resetForNewMatch("banana");
    const afterReset = await memory.get("banana");
    expect(afterReset.botTilt).toBeUndefined();
    expect(afterReset.botGrudge).toBeUndefined();
    expect(afterReset.recentLineIds).toEqual(["steal_calm", "nemesis_3"]);
  });

  it("filters scenarios by actorIsHuman / targetIsHuman and self.difficulty", async () => {
    const impossibleOnly = defineScenario({
      id: "impossible-only-roast",
      factType: "BID_PLACED",
      tier: "NOTABLE",
      voice: "NOT_ACTOR",
      match: (_f, ctx) =>
        ctx.actorIsHuman &&
        ctx.role !== "ACTOR" &&
        ctx.difficulty === "Impossible",
    });
    const director = createDialogueDirector({
      scenarios: [impossibleOnly],
      catalog: {
        getLines: async () => [
          line("impossible_roast_1", "impossible-only-roast"),
        ],
      },
      memory: new InMemoryLobbyMemory(),
      clock: () => 1_000,
      random: () => 0,
    });

    const players: LobbyPlayer[] = [
      { id: 0, name: "Alex", difficulty: null, isOnline: true },
      { id: 1, name: "DumbBot", difficulty: "Dumb", botTone: "Toxic" },
      { id: 2, name: "PrologGod", difficulty: "Impossible", botTone: "Toxic" },
    ];

    const botBid = makeBid({
      actorId: 1,
      bid: 2,
      round: 3,
      totalBidsSoFar: 2,
      isLastBidder: false,
      isHighestBidSoFar: false,
    });
    expect(await director.react(botBid, makeLobby(players))).toBeNull();

    const humanBid = makeBid({
      actorId: 0,
      bid: 2,
      round: 3,
      totalBidsSoFar: 4,
      isLastBidder: true,
      isHighestBidSoFar: false,
    });
    const res = await director.react(humanBid, makeLobby(players));
    expect(res?.playerId).toBe(2);
    expect(res?.lineId).toBe("impossible_roast_1");
  });

  it("picks dumb-dealer-yolo for a Dumb dealer overbidding a calm table and prevents 3rd-person self-narration on GAME_ENDED", async () => {
    const director = createDialogueDirector({
      catalog: {
        getLines: async () => [
          line("dumb_yolo_1", "dumb-dealer-yolo", { tone: "Toxic" }),
          line("bloodbath_1", "table-overbid", { tone: "Toxic" }),
          line("game_std_1", "game-standard", { tone: "Friendly" }),
        ],
      },
      memory: new InMemoryLobbyMemory(),
      clock: () => 5_000,
      random: () => 0,
    });

    const players: LobbyPlayer[] = [
      { id: 0, name: "Alex", difficulty: null, isOnline: true },
      { id: 1, name: "Bot-1", difficulty: "Impossible", botTone: "Friendly" },
      { id: 2, name: "Bot-2", difficulty: "Dumb", botTone: "Toxic" },
    ];

    const dumbDealerYolo = makeBid({
      actorId: 2,
      bid: 3,
      round: 4,
      bidsBefore: 4,
      totalBidsSoFar: 7,
      forbiddenBid: 0,
      isLastBidder: true,
      isHighestBidSoFar: true,
      bidsByPlayer: { "0": 1, "1": 0, "2": 3 },
    });
    const yoloRes = await director.react(dumbDealerYolo, makeLobby(players));
    expect(yoloRes?.playerId).toBe(2);
    expect(yoloRes?.lineId).toBe("dumb_yolo_1");

    const gameEnd = makeGame({
      actorId: 1,
      targetId: 2,
      winnerScore: 150,
      lastScore: 40,
      margin: 40,
    });
    expect(await director.react(gameEnd, makeLobby(players))).toBeNull();

    const withSpectator: LobbyPlayer[] = [
      ...players,
      { id: 3, name: "Bot-3", difficulty: "Hard", botTone: "Friendly" },
    ];
    const specRes = await director.react(gameEnd, makeLobby(withSpectator));
    expect(specRes?.playerId).toBe(3);
    expect(specRes?.lineId).toBe("game_std_1");
  });
});
