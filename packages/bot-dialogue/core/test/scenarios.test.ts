import { describe, expect, it } from "vitest";

import {
  type BidPlacedFact,
  type CardPlayedFact,
  type GameEndedFact,
  matchesScenario,
  type RoundEndedFact,
  SCENARIOS,
  type ScenarioContext,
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

const baseCtx: ScenarioContext = {
  botId: 1,
  role: "SPECTATOR",
  difficulty: "Hard",
  tilt: 0,
  grudgeOnActor: 0,
  actorIsHuman: true,
  targetIsHuman: false,
};

const get = (id: string, factType?: string) => {
  const s = SCENARIOS.find(
    (item) =>
      item.id === id && (factType === undefined || item.factType === factType),
  );
  if (!s) throw new Error(`Missing scenario ${id}`);
  return s;
};

describe("Typed SCENARIOS registry (25 orthogonal archetypes)", () => {
  it("enforces Round 1 forced-card guards on tactical trick scenarios", () => {
    const r1Fact = makeTrick({
      actorId: 0,
      round: 1,
      winnerBid: 0,
      winnerTricksWon: 1,
      winningCard: { type: "Standard", rank: 4, color: "Red" },
      trickNumber: 1,
      wonOnLastCard: true,
      target: {
        playerId: 1,
        card: { type: "Standard", rank: 13, color: "Red" },
        isTrump: false,
        bid: 1,
        tricksWon: 0,
      },
    });
    expect(matchesScenario(get("poisoned-zero"), r1Fact, baseCtx)).toBe(false);
    expect(
      matchesScenario(get("bot-robbed", "TRICK_ENDED"), r1Fact, {
        ...baseCtx,
        role: "TARGET",
      }),
    ).toBe(false);
    expect(
      matchesScenario(get("buzzer-ruin-bot"), r1Fact, {
        ...baseCtx,
        role: "TARGET",
      }),
    ).toBe(false);
  });

  it("matches poisoned-zero and both saved-from-bust directions", () => {
    const poisoned = makeTrick({
      actorId: 0,
      round: 4,
      winnerBid: 0,
      winnerTricksWon: 1,
      winningCard: { type: "Standard", rank: 5, color: "Blue" },
      trickNumber: 2,
    });
    expect(matchesScenario(get("poisoned-zero"), poisoned, baseCtx)).toBe(true);
    expect(
      matchesScenario(get("poisoned-zero"), poisoned, {
        ...baseCtx,
        role: "ACTOR",
      }),
    ).toBe(false);

    const botSaved = makeTrick({
      actorId: 0,
      round: 4,
      winnerTricksWon: 1,
      winningCard: { type: "Standard", rank: 13, color: "Red" },
      target: {
        playerId: 1,
        card: { type: "Standard", rank: 12, color: "Red" },
        isTrump: false,
        bid: 1,
        tricksWon: 1,
      },
    });
    expect(
      matchesScenario(get("bot-saved-from-bust"), botSaved, {
        ...baseCtx,
        role: "TARGET",
      }),
    ).toBe(true);

    const humanSaved = makeTrick({
      actorId: 1,
      round: 4,
      winnerTricksWon: 1,
      winningCard: { type: "Standard", rank: 13, color: "Red" },
      target: {
        playerId: 0,
        card: { type: "Standard", rank: 12, color: "Red" },
        isTrump: false,
        bid: 1,
        tricksWon: 1,
      },
    });
    expect(
      matchesScenario(get("human-saved-from-bust"), humanSaved, {
        ...baseCtx,
        role: "ACTOR",
        actorIsHuman: false,
        targetIsHuman: true,
      }),
    ).toBe(true);
  });

  it("matches instant CARD_PLAYED Wizard scenarios including Round 1 clash and hoarder", () => {
    const r1Clash = makeCard({
      actorId: 1,
      round: 1,
      card: { type: "Wizard", id: 2 },
      isWinningCard: false,
      wizardCount: 2,
    });
    expect(matchesScenario(get("wizard-clash"), r1Clash, baseCtx)).toBe(true);

    const r8TwoWizards = makeCard({
      actorId: 1,
      round: 8,
      card: { type: "Wizard", id: 2 },
      isWinningCard: false,
      wizardCount: 2,
    });
    expect(matchesScenario(get("wizard-clash"), r8TwoWizards, baseCtx)).toBe(
      false,
    );

    const r2Double = makeCard({
      actorId: 0,
      round: 2,
      trickNumber: 2,
      card: { type: "Wizard", id: 2 },
      isWinningCard: true,
      actorWizardsWon: 2,
      actorBid: 2,
      actorTricksWon: 1,
    });
    expect(matchesScenario(get("wizard-hoarder"), r2Double, baseCtx)).toBe(
      true,
    );

    const r12Monopoly = makeCard({
      actorId: 0,
      round: 12,
      trickNumber: 7,
      card: { type: "Wizard", id: 3 },
      isWinningCard: true,
      actorWizardsWon: 3,
      actorBid: 4,
      actorTricksWon: 2,
    });
    expect(matchesScenario(get("wizard-hoarder"), r12Monopoly, baseCtx)).toBe(
      true,
    );

    const snipeHuman11 = makeCard({
      actorId: 1,
      round: 4,
      card: { type: "Wizard", id: 1 },
      isWinningCard: true,
      target: {
        playerId: 0,
        card: { type: "Standard", rank: 11, color: "Blue" },
        isTrump: false,
        bid: 2,
        tricksWon: 0,
      },
    });
    expect(
      matchesScenario(get("bot-snipes-human"), snipeHuman11, {
        ...baseCtx,
        role: "ACTOR",
        actorIsHuman: false,
        targetIsHuman: true,
      }),
    ).toBe(true);

    const stealBot12 = makeCard({
      actorId: 0,
      round: 4,
      card: { type: "Wizard", id: 1 },
      isWinningCard: true,
      target: {
        playerId: 1,
        card: { type: "Standard", rank: 12, color: "Red" },
        isTrump: false,
        bid: 2,
        tricksWon: 0,
      },
    });
    expect(
      matchesScenario(get("bot-robbed", "CARD_PLAYED"), stealBot12, {
        ...baseCtx,
        role: "TARGET",
      }),
    ).toBe(true);
    expect(
      matchesScenario(get("bot-nemesis", "CARD_PLAYED"), stealBot12, {
        ...baseCtx,
        role: "TARGET",
        grudgeOnActor: 2,
      }),
    ).toBe(true);
  });

  it("matches bidding, round-end, and match-end archetypes", () => {
    const boldBid = makeBid({
      actorId: 0,
      bid: 3,
      round: 5,
      totalBidsSoFar: 6,
      isLastBidder: true,
      isHighestBidSoFar: true,
    });
    expect(matchesScenario(get("human-bold-bid"), boldBid, baseCtx)).toBe(true);

    const bloodbath = makeBid({
      actorId: 0,
      bid: 2,
      round: 4,
      bidsBefore: 5,
      totalBidsSoFar: 7,
      isLastBidder: true,
      bidsByPlayer: { "0": 2, "1": 1, "2": 2, "3": 2 },
    });
    expect(
      matchesScenario(get("table-overbid"), bloodbath, {
        ...baseCtx,
        botId: 1,
      }),
    ).toBe(true);
    expect(
      matchesScenario(get("table-overbid"), bloodbath, {
        ...baseCtx,
        botId: 2,
      }),
    ).toBe(false);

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
    expect(
      matchesScenario(get("dumb-dealer-yolo"), dumbDealerYolo, {
        ...baseCtx,
        botId: 2,
        role: "ACTOR",
        difficulty: "Dumb",
        actorIsHuman: false,
      }),
    ).toBe(true);

    const disaster = makeRound({
      round: 4,
      actorId: 1,
      targetId: 0,
      topGain: 30,
      worstLoss: -40,
      bustedCount: 1,
      hitCount: 3,
    });
    expect(
      matchesScenario(get("human-round-disaster"), disaster, {
        ...baseCtx,
        actorIsHuman: false,
        targetIsHuman: true,
      }),
    ).toBe(true);

    const blowout = makeGame({
      actorId: 0,
      targetId: 1,
      winnerScore: 180,
      lastScore: 20,
      margin: 90,
    });
    expect(matchesScenario(get("game-landslide"), blowout, baseCtx)).toBe(true);
    expect(matchesScenario(get("game-close"), blowout, baseCtx)).toBe(false);
  });

  it("enforces grammatical voice invariants across prod.local.sql templates when present", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const seedPath = path.resolve(
      process.cwd(),
      "../../../supabase/seeds/prod.local.sql",
    );
    if (!fs.existsSync(seedPath)) return;

    const sql = fs.readFileSync(seedPath, "utf8");
    const lineScenario = new Map<string, string>();
    for (const m of sql.matchAll(
      /INSERT INTO bot_dialogue\.lines VALUES \('([^']+)',[^,]+,[^,]+,[^,]+,[^,]+,[^,]+, '([^']+)'\);/g,
    )) {
      lineScenario.set(m[1], m[2]);
    }

    for (const m of sql.matchAll(
      /INSERT INTO bot_dialogue\.line_translations VALUES \('([^']+)', '[^']+', '((?:[^']|'')*)'\);/g,
    )) {
      const sid = lineScenario.get(m[1]);
      if (!sid) continue;
      const matches = SCENARIOS.filter((s) => s.id === sid);
      expect(
        matches.length,
        `Unknown scenario_id "${sid}" in prod.local.sql`,
      ).toBeGreaterThan(0);
      const template = m[2];
      for (const scenario of matches) {
        if (template.includes("{actor}")) {
          expect(
            scenario.voice === "ACTOR" || scenario.voice === "ANY",
            `${sid} has {actor} with voice=${scenario.voice}`,
          ).toBe(false);
        }
        if (template.includes("{target}")) {
          expect(
            scenario.voice === "TARGET" ||
              scenario.voice === "NOT_ACTOR" ||
              scenario.voice === "ANY",
            `${sid} has {target} with voice=${scenario.voice}`,
          ).toBe(false);
        }
      }
    }
  });
});
