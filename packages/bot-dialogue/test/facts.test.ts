import { describe, expect, it } from "vitest";

import { ObjectiveFactSchema, TrickCardSchema } from "../src/index.ts";

describe("ObjectiveFact invariants", () => {
  it("rejects TrickCard with mismatched kind and rank/color", () => {
    expect(TrickCardSchema.safeParse({ kind: "WIZARD" }).success).toBe(true);
    expect(
      TrickCardSchema.safeParse({ kind: "STANDARD", rank: 13 }).success,
    ).toBe(false);
  });

  it("rejects BID_PLACED when bid exceeds round or totalBidsSoFar", () => {
    const overRound = ObjectiveFactSchema.safeParse({
      type: "BID_PLACED",
      lobbyId: "banana",
      actorId: 0,
      bid: 3,
      round: 2,
      totalBidsSoFar: 3,
      isLastBidder: false,
    });
    expect(overRound.success).toBe(false);

    const underTotal = ObjectiveFactSchema.safeParse({
      type: "BID_PLACED",
      lobbyId: "banana",
      actorId: 0,
      bid: 2,
      round: 3,
      totalBidsSoFar: 1,
      isLastBidder: false,
    });
    expect(underTotal.success).toBe(false);
  });

  it("rejects TRICK_ENDED when winner and target are the same player", () => {
    const selfOvertake = ObjectiveFactSchema.safeParse({
      type: "TRICK_ENDED",
      lobbyId: "banana",
      actorId: 1,
      winningCard: { kind: "WIZARD" },
      target: {
        playerId: 1,
        card: { kind: "STANDARD", rank: 13, color: "Red", isTrump: false },
      },
    });
    expect(selfOvertake.success).toBe(false);
  });
});
