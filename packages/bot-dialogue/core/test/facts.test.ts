import { CardSchema } from "@wizard/protocol";
import { describe, expect, it } from "vitest";

import {
  bidPlacedFact,
  extractFactParams,
  trickEndedFact,
} from "../src/index.ts";

describe("ObjectiveFact invariants", () => {
  it("validates CardSchema shapes", () => {
    expect(CardSchema.safeParse({ type: "Wizard", id: 1 }).success).toBe(true);
    expect(CardSchema.safeParse({ type: "Standard", rank: 13 }).success).toBe(
      false,
    );
  });

  it("rejects BID_PLACED when bid exceeds round or totalBidsSoFar", () => {
    expect(
      bidPlacedFact.create({
        lobbyId: "banana",
        actorId: 0,
        bid: 3,
        round: 2,
        totalBidsSoFar: 3,
        isLastBidder: false,
        isHighestBidSoFar: true,
      }),
    ).toBeNull();

    expect(
      bidPlacedFact.create({
        lobbyId: "banana",
        actorId: 0,
        bid: 2,
        round: 3,
        totalBidsSoFar: 1,
        isLastBidder: false,
        isHighestBidSoFar: true,
      }),
    ).toBeNull();
  });

  it("rejects TRICK_ENDED when winner and target are the same player", () => {
    expect(
      trickEndedFact.create({
        lobbyId: "banana",
        actorId: 1,
        winningCard: { type: "Wizard", id: 1 },
        winningCardIsTrump: false,
        target: {
          playerId: 1,
          card: { type: "Standard", rank: 13, color: "Red" },
          isTrump: false,
        },
      }),
    ).toBeNull();
  });

  it("extracts overbid_delta in BID_PLACED params", () => {
    const fact = bidPlacedFact.create({
      lobbyId: "banana",
      actorId: 0,
      bid: 2,
      round: 2,
      totalBidsSoFar: 4,
      isLastBidder: true,
      isHighestBidSoFar: true,
    });
    expect(fact).not.toBeNull();
    const params = extractFactParams(fact!, { id: 0, name: "Bot-1" }, [
      { id: 0, name: "Bot-1" },
    ]);
    expect(params.overbid_delta).toBe(2);
  });
});
