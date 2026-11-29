import { describe, expect, it } from "vitest";

import {
  DialogueRuleSchema,
  matchesRule,
  type ObjectiveFact,
} from "../src/index.ts";

describe("matchesRule (sift)", () => {
  it("matches TRICK_ENDED by roleFilter BOT and nested target.card attributes", () => {
    const rule = DialogueRuleSchema.parse({
      id: "wizard-over-high-card",
      factType: "TRICK_ENDED",
      roleFilter: "BOT",
      where: {
        $or: [
          { "winningCard.kind": "WIZARD" },
          { "winningCard.isTrump": true },
        ],
        "target.card.rank": { $gte: 12 },
      },
      lines: [{ lineId: "wizard_steal_1", tone: "Toxic", delivery: "public" }],
    });

    const fact: ObjectiveFact = {
      type: "TRICK_ENDED",
      lobbyId: "banana",
      actorId: 1,
      winningCard: { kind: "WIZARD" },
      target: {
        playerId: 0,
        card: { kind: "STANDARD", rank: 13, color: "Red", isTrump: false },
      },
    };

    expect(matchesRule(rule, fact, 1)).toBe(true);
    expect(matchesRule(rule, fact, 2)).toBe(false);
  });

  it("matches BID_PLACED with MongoDB-style comparisons", () => {
    const rule = DialogueRuleSchema.parse({
      id: "bold-last-bid",
      factType: "BID_PLACED",
      roleFilter: "OPPONENT",
      where: {
        bid: { $gte: 3 },
        totalBidsSoFar: { $gt: 3 },
        isLastBidder: true,
      },
      lines: [{ lineId: "bold_bid_1", tone: "Toxic", delivery: "dm" }],
    });

    expect(
      matchesRule(
        rule,
        {
          type: "BID_PLACED",
          lobbyId: "banana",
          actorId: 0,
          bid: 4,
          round: 4,
          totalBidsSoFar: 6,
          isLastBidder: true,
        },
        1,
      ),
    ).toBe(true);

    expect(
      matchesRule(
        rule,
        {
          type: "BID_PLACED",
          lobbyId: "banana",
          actorId: 0,
          bid: 2,
          round: 4,
          totalBidsSoFar: 3,
          isLastBidder: false,
        },
        1,
      ),
    ).toBe(false);
  });
});
