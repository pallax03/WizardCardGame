import { describe, expect, it } from "vitest";

import {
  bidPlacedFact,
  DialogueRuleSchema,
  matchesRule,
  trickEndedFact,
} from "../src/index.ts";

describe("matchesRule (sift)", () => {
  it("matches TRICK_ENDED by self.role and nested target.card attributes", () => {
    const rule = DialogueRuleSchema.parse({
      id: "wizard-over-high-card",
      factType: "TRICK_ENDED",
      where: {
        "self.role": "ACTOR",
        $or: [{ "winningCard.type": "Wizard" }, { winningCardIsTrump: true }],
        "target.card.rank": { $gte: 12 },
      },
      lines: [{ lineId: "wizard_steal_1", tone: "Toxic", delivery: "public" }],
    });

    const fact = trickEndedFact.create({
      lobbyId: "banana",
      actorId: 1,
      round: 1,
      winnerTricksWon: 1,
      winningCard: { type: "Wizard", id: 1 },
      winningCardIsTrump: false,
      target: {
        playerId: 0,
        card: { type: "Standard", rank: 13, color: "Red" },
        isTrump: false,
      },
    })!;

    expect(matchesRule(rule, fact, 1)).toBe(true);
    expect(matchesRule(rule, fact, 2)).toBe(false);
  });

  it("matches BID_PLACED with relative fields", () => {
    const rule = DialogueRuleSchema.parse({
      id: "bold-last-bid",
      factType: "BID_PLACED",
      where: {
        "self.role": { $ne: "ACTOR" },
        bidRatio: { $gte: 0.6 },
        isHighestBidSoFar: true,
        isLastBidder: true,
      },
      lines: [{ lineId: "bold_bid_1", tone: "Toxic", delivery: "dm" }],
    });

    const high = bidPlacedFact.create({
      lobbyId: "banana",
      actorId: 0,
      bid: 4,
      round: 4,
      totalBidsSoFar: 6,
      isLastBidder: true,
      isHighestBidSoFar: true,
    })!;
    const low = bidPlacedFact.create({
      lobbyId: "banana",
      actorId: 0,
      bid: 2,
      round: 4,
      totalBidsSoFar: 3,
      isLastBidder: false,
      isHighestBidSoFar: false,
    })!;

    expect(matchesRule(rule, high, 1)).toBe(true);
    expect(matchesRule(rule, low, 1)).toBe(false);
  });
});
