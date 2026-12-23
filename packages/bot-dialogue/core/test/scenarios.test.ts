import { describe, expect, it } from "vitest";

import {
  type AfkReplacedFact,
  type BidPlacedFact,
  type BotSpokeFact,
  type CardPlayedFact,
  DialogueLineSchema,
  type GameEndedFact,
  matchesScenario,
  matchesVoice,
  resolveScenarioLane,
  type RoundEndedFact,
  type ScenarioContext,
  SCENARIOS,
  type StrikeReceivedFact,
  type TrickEndedFact,
} from "../src/index.ts";

const baseCtx: ScenarioContext = {
  role: "SPECTATOR",
  actorIsHuman: true,
  targetIsHuman: false,
};

const getBy = (id: string, factType?: string) => {
  const found = SCENARIOS.find(
    (s) => s.id === id && (!factType || s.factType === factType),
  );
  if (!found) throw new Error(`Missing scenario ${id}`);
  return found;
};

describe("SpeakerVoice & 17 Model C Archetypes", () => {
  it("enforces SpeakerVoice invariants, 17 unique IDs, and first-match ordering", () => {
    expect(matchesVoice("ACTOR", "ACTOR")).toBe(true);
    expect(matchesVoice("ACTOR", "SPECTATOR")).toBe(false);
    expect(matchesVoice("TARGET", "TARGET")).toBe(true);
    expect(matchesVoice("NOT_ACTOR", "ACTOR")).toBe(false);
    expect(matchesVoice("NOT_ACTOR", "SPECTATOR")).toBe(true);
    expect(matchesVoice("NOT_TARGET", "TARGET")).toBe(false);
    expect(matchesVoice("SPECTATOR", "SPECTATOR")).toBe(true);

    expect(SCENARIOS).toHaveLength(18);
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(17);

    // Explicit first-match ordering contracts (more specific MUST precede fallback).
    const idx = (id: string) => SCENARIOS.findIndex((s) => s.id === id);
    expect(idx("poisoned-zero")).toBeLessThan(idx("human-busted"));
    expect(idx("human-round-disaster")).toBeLessThan(idx("round-big-score"));
    expect(idx("bot-round-scapegoat")).toBeLessThan(idx("round-big-score"));
    expect(idx("game-close")).toBeLessThan(idx("game-standard"));
    expect(idx("bot-rank-roast")).toBeLessThan(idx("bot-pile-on"));

    expect(
      DialogueLineSchema.parse({
        lineId: "l1",
        scenarioId: "bot-robbed",
        tone: "Toxic",
      }),
    ).toMatchObject({ intensity: 1, delivery: "public" });
  });

  it("matches instant Wizard CARD_PLAYED archetypes and promotes contract-killing steals to CLIMAX", () => {
    const clash: CardPlayedFact = {
      type: "CARD_PLAYED",
      actorId: 0,
      round: 1,
      trickNumber: 1,
      card: { type: "Wizard", id: 2 },
      isWinningCard: false,
      wizardCount: 2,
    };
    expect(
      matchesScenario(getBy("wizard-clash"), clash, {
        ...baseCtx,
        role: "SPECTATOR",
      }),
    ).toBe(true);

    const wizSteal: CardPlayedFact = {
      type: "CARD_PLAYED",
      actorId: 0,
      round: 4,
      trickNumber: 2,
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
    };
    expect(
      matchesScenario(getBy("bot-robbed", "CARD_PLAYED"), wizSteal, {
        ...baseCtx,
        role: "TARGET",
      }),
    ).toBe(true);
    expect(
      resolveScenarioLane(getBy("bot-robbed", "CARD_PLAYED"), wizSteal),
    ).toBe("BANTER");
    expect(
      resolveScenarioLane(getBy("bot-robbed", "CARD_PLAYED"), {
        ...wizSteal,
        trickNumber: 3,
      }),
    ).toBe("CLIMAX");

    const deadSteal: CardPlayedFact = { ...wizSteal, trickNumber: 4 };
    expect(
      matchesScenario(getBy("bot-robbed", "CARD_PLAYED"), deadSteal, {
        ...baseCtx,
        role: "TARGET",
      }),
    ).toBe(false);

    const botSnipes: CardPlayedFact = {
      ...wizSteal,
      actorId: 1,
      target: {
        playerId: 0,
        card: { type: "Standard", rank: 11, color: "Blue" },
        isTrump: false,
        bid: 2,
        tricksWon: 0,
      },
    };
    expect(
      matchesScenario(getBy("bot-snipes-human"), botSnipes, {
        ...baseCtx,
        role: "ACTOR",
        actorIsHuman: false,
        targetIsHuman: true,
      }),
    ).toBe(true);
  });

  it("matches TRICK_ENDED archetypes focusing mid-trick busts on humans and Wizard self-busts", () => {
    const saved: TrickEndedFact = {
      type: "TRICK_ENDED",
      actorId: 1,
      round: 4,
      trickNumber: 3,
      winnerBid: 2,
      winnerTricksWon: 2,
      winningCard: { type: "Standard", rank: 13, color: "Red" },
      winningCardIsTrump: true,
      target: {
        playerId: 0,
        card: { type: "Standard", rank: 12, color: "Red" },
        isTrump: true,
        bid: 1,
        tricksWon: 1,
      },
    };
    expect(
      matchesScenario(getBy("human-saved-from-bust"), saved, {
        ...baseCtx,
        role: "ACTOR",
        actorIsHuman: false,
        targetIsHuman: true,
      }),
    ).toBe(true);

    const poisoned: TrickEndedFact = {
      type: "TRICK_ENDED",
      actorId: 0,
      round: 4,
      trickNumber: 2,
      winnerBid: 0,
      winnerTricksWon: 1,
      winningCard: { type: "Standard", rank: 5, color: "Green" },
      winningCardIsTrump: false,
    };
    expect(matchesScenario(getBy("poisoned-zero"), poisoned, baseCtx)).toBe(
      true,
    );

    const nonWizRob: TrickEndedFact = {
      type: "TRICK_ENDED",
      actorId: 0,
      round: 4,
      trickNumber: 2,
      winnerBid: 2,
      winnerTricksWon: 1,
      winningCard: { type: "Standard", rank: 13, color: "Red" },
      winningCardIsTrump: false,
      target: {
        playerId: 1,
        card: { type: "Standard", rank: 12, color: "Red" },
        isTrump: false,
        bid: 2,
        tricksWon: 0,
      },
    };
    expect(
      matchesScenario(getBy("bot-robbed", "TRICK_ENDED"), nonWizRob, {
        ...baseCtx,
        role: "TARGET",
      }),
    ).toBe(true);
    expect(
      matchesScenario(
        getBy("bot-robbed", "TRICK_ENDED"),
        { ...nonWizRob, winningCard: { type: "Wizard", id: 1 } },
        { ...baseCtx, role: "TARGET" },
      ),
    ).toBe(false);

    const bust: TrickEndedFact = {
      type: "TRICK_ENDED",
      actorId: 0,
      round: 4,
      trickNumber: 2,
      winnerBid: 1,
      winnerTricksWon: 2,
      winningCard: { type: "Standard", rank: 10, color: "Red" },
      winningCardIsTrump: false,
    };
    expect(matchesScenario(getBy("human-busted"), bust, baseCtx)).toBe(true);
    expect(
      matchesScenario(getBy("human-busted"), bust, {
        ...baseCtx,
        actorIsHuman: false,
      }),
    ).toBe(false);

    const round2WizardBust: TrickEndedFact = {
      ...bust,
      round: 2,
      trickNumber: 2,
      winnerBid: 0,
      winnerTricksWon: 2,
      winningCard: { type: "Wizard", id: 1 },
    };
    expect(
      matchesScenario(getBy("human-busted"), round2WizardBust, {
        ...baseCtx,
        actorIsHuman: false,
      }),
    ).toBe(true);
    expect(resolveScenarioLane(getBy("human-busted"), round2WizardBust)).toBe(
      "CLIMAX",
    );
  });

  it("matches bidding, round-end, match-end, strike, and orthogonal BOT_SPOKE social chains", () => {
    const routineBid: BidPlacedFact = {
      type: "BID_PLACED",
      actorId: 0,
      bid: 3,
      round: 5,
    };
    expect(matchesScenario(getBy("human-bold-bid"), routineBid, baseCtx)).toBe(
      false,
    );
    expect(
      matchesScenario(
        getBy("human-bold-bid"),
        { ...routineBid, bid: 4, round: 6 },
        { ...baseCtx, actorIsHuman: false },
      ),
    ).toBe(true);

    const roundDisaster: RoundEndedFact = {
      type: "ROUND_ENDED",
      round: 4,
      actorId: 1,
      targetId: 0,
      topGain: 30,
      worstLoss: -40,
      bustedCount: 1,
      hitCount: 2,
    };
    expect(
      matchesScenario(getBy("human-round-disaster"), roundDisaster, {
        ...baseCtx,
        role: "ACTOR",
        actorIsHuman: false,
        targetIsHuman: true,
      }),
    ).toBe(true);

    const scapegoat: RoundEndedFact = {
      ...roundDisaster,
      actorId: 0,
      targetId: 1,
      worstLoss: -20,
      bustedCount: 3,
      hitCount: 3,
    };
    expect(
      matchesScenario(getBy("bot-round-scapegoat"), scapegoat, {
        ...baseCtx,
        role: "TARGET",
      }),
    ).toBe(true);

    const bigScore: RoundEndedFact = {
      ...roundDisaster,
      round: 3,
      actorId: 0,
      topGain: 40,
      worstLoss: -10,
      bustedCount: 1,
      hitCount: 5,
    };
    expect(matchesScenario(getBy("round-big-score"), bigScore, baseCtx)).toBe(
      true,
    );
    expect(
      matchesScenario(
        getBy("round-big-score"),
        { ...bigScore, round: 6, topGain: 40 },
        baseCtx,
      ),
    ).toBe(false);
    expect(
      matchesScenario(
        getBy("round-big-score"),
        { ...bigScore, round: 6, topGain: 50 },
        baseCtx,
      ),
    ).toBe(true);

    const closeGame: GameEndedFact = {
      type: "GAME_ENDED",
      actorId: 0,
      targetId: 2,
      winnerScore: 100,
      margin: 15,
    };
    expect(matchesScenario(getBy("game-close"), closeGame, baseCtx)).toBe(true);
    expect(
      matchesScenario(
        getBy("game-standard"),
        { ...closeGame, margin: 25 },
        baseCtx,
      ),
    ).toBe(true);

    const strike1: StrikeReceivedFact = {
      type: "STRIKE_RECEIVED",
      actorId: 0,
      strikes: 1,
      maxStrikes: 3,
    };
    expect(matchesScenario(getBy("strike-warning"), strike1, baseCtx)).toBe(
      true,
    );

    const afk: AfkReplacedFact = { type: "AFK_REPLACED", actorId: 1 };
    expect(
      matchesScenario(getBy("afk-takeover"), afk, {
        ...baseCtx,
        role: "ACTOR",
      }),
    ).toBe(true);

    // Self-rage Toxic bot -> triggers both bot-calm-down (Friendly) and bot-pile-on (Toxic).
    const rageSpoke: BotSpokeFact = {
      type: "BOT_SPOKE",
      actorId: 1,
      tone: "Toxic",
      tilt: 2,
      scenarioId: "bot-robbed",
      lane: "BANTER",
    };
    expect(
      matchesScenario(getBy("bot-calm-down"), rageSpoke, {
        ...baseCtx,
        role: "SPECTATOR",
      }),
    ).toBe(true);
    expect(
      matchesScenario(getBy("bot-pile-on"), rageSpoke, {
        ...baseCtx,
        role: "SPECTATOR",
      }),
    ).toBe(true);

    // Smug taunt by a tilted Toxic bot MUST NOT trigger bot-calm-down!
    const tauntSpoke: BotSpokeFact = {
      type: "BOT_SPOKE",
      actorId: 3,
      tone: "Toxic",
      tilt: 3,
      scenarioId: "human-busted",
      lane: "BANTER",
      actorScore: 80,
      actorIsTrailing: true,
    };
    expect(
      matchesScenario(getBy("bot-calm-down"), tauntSpoke, {
        ...baseCtx,
        role: "SPECTATOR",
      }),
    ).toBe(false);
    // Instead, because actorIsTrailing === true, it triggers score-aware bot-rank-roast!
    expect(
      matchesScenario(getBy("bot-rank-roast"), tauntSpoke, {
        ...baseCtx,
        role: "SPECTATOR",
      }),
    ).toBe(true);
    expect(
      matchesScenario(
        getBy("bot-rank-roast"),
        { ...tauntSpoke, actorIsTrailing: false },
        { ...baseCtx, role: "SPECTATOR" },
      ),
    ).toBe(false);
  });
});
