import { CardSchema } from "@wizard/protocol";
import { describe, expect, it } from "vitest";

import {
  afkReplacedFact,
  bidPlacedFact,
  extractFactParams,
  gameEndedFact,
  roundEndedFact,
  strikeReceivedFact,
  trickEndedFact,
  trumpRevealedFact,
} from "../src/index.ts";

describe("ObjectiveFact invariants", () => {
  it("validates CardSchema shapes", () => {
    expect(CardSchema.safeParse({ type: "Wizard", id: 1 }).success).toBe(true);
    expect(CardSchema.safeParse({ type: "Standard", rank: 13 }).success).toBe(
      false,
    );
  });

  it("rejects BID_PLACED when bid exceeds round or totalBidsSoFar and tracks isZeroBid", () => {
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

    const zeroBid = bidPlacedFact.create({
      lobbyId: "banana",
      actorId: 0,
      bid: 0,
      round: 4,
      totalBidsSoFar: 2,
      isLastBidder: false,
      isHighestBidSoFar: false,
    });
    expect(zeroBid?.isZeroBid).toBe(true);
  });

  it("validates TRICK_ENDED and computes bust/hit/allJesters flags and params", () => {
    expect(
      trickEndedFact.create({
        lobbyId: "banana",
        actorId: 1,
        round: 2,
        winnerTricksWon: 1,
        winningCard: { type: "Wizard", id: 1 },
        winningCardIsTrump: false,
        target: {
          playerId: 1,
          card: { type: "Standard", rank: 13, color: "Red" },
          isTrump: false,
        },
      }),
    ).toBeNull();

    const busted = trickEndedFact.create({
      lobbyId: "banana",
      actorId: 0,
      round: 3,
      winnerBid: 1,
      winnerTricksWon: 2,
      winningCard: { type: "Jester", id: 1 },
      winningCardIsTrump: false,
    });
    expect(busted).toMatchObject({
      winnerJustBusted: true,
      winnerHitBid: false,
      allJesters: true,
    });

    const params = extractFactParams(busted!, { id: 1, name: "Bot-1" }, [
      { id: 0, name: "Alex" },
      { id: 1, name: "Bot-1" },
    ]);
    expect(params).toMatchObject({
      round: 3,
      winner_bid: 1,
      winner_tricks_won: 2,
    });

    const hit = trickEndedFact.create({
      lobbyId: "banana",
      actorId: 0,
      round: 3,
      winnerBid: 2,
      winnerTricksWon: 2,
      winningCard: { type: "Standard", rank: 10, color: "Blue" },
      winningCardIsTrump: true,
    });
    expect(hit).toMatchObject({
      winnerJustBusted: false,
      winnerHitBid: true,
      allJesters: false,
    });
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

  it("validates TRUMP_REVEALED for WIZARD_CHOSEN and NO_TRUMP", () => {
    expect(
      trumpRevealedFact.create({
        lobbyId: "banana",
        round: 2,
        kind: "WIZARD_CHOSEN",
      }),
    ).toBeNull();

    const noTrump = trumpRevealedFact.create({
      lobbyId: "banana",
      round: 3,
      kind: "NO_TRUMP",
    });
    expect(noTrump).not.toBeNull();
    const noTrumpParams = extractFactParams(
      noTrump!,
      { id: 1, name: "Bot-1" },
      [{ id: 1, name: "Bot-1" }],
    );
    expect(noTrumpParams).toEqual({ bot_name: "Bot-1", round: 3 });

    const chosen = trumpRevealedFact.create({
      lobbyId: "banana",
      round: 3,
      kind: "WIZARD_CHOSEN",
      actorId: 0,
      color: "Red",
    });
    expect(
      extractFactParams(chosen!, { id: 1, name: "Bot-1" }, [
        { id: 0, name: "Alex" },
        { id: 1, name: "Bot-1" },
      ]),
    ).toMatchObject({
      actor: "Alex",
      round: 3,
      trump_color: "Red",
    });
  });

  it("validates ROUND_ENDED and GAME_ENDED invariants and params", () => {
    expect(
      roundEndedFact.create({
        lobbyId: "banana",
        round: 2,
        actorId: 0,
        targetId: 0,
        topGain: 30,
        worstLoss: -10,
        bustedCount: 1,
        hitCount: 1,
        allHit: false,
        allBusted: false,
        leadChanged: true,
        leaderId: 0,
        leaderScore: 50,
        leaderMargin: 20,
      }),
    ).toBeNull();

    const roundFact = roundEndedFact.create({
      lobbyId: "banana",
      round: 2,
      actorId: 0,
      targetId: 1,
      topGain: 30,
      worstLoss: -20,
      bustedCount: 1,
      hitCount: 1,
      allHit: false,
      allBusted: false,
      leadChanged: true,
      leaderId: 0,
      leaderScore: 60,
      leaderMargin: 30,
    });
    expect(
      extractFactParams(roundFact!, { id: 1, name: "Bot-1" }, [
        { id: 0, name: "Alex" },
        { id: 1, name: "Bot-1" },
      ]),
    ).toMatchObject({
      round: 2,
      actor: "Alex",
      target: "Bot-1",
      top_gain: 30,
      worst_loss: -20,
      leader: "Alex",
      leader_score: 60,
      leader_margin: 30,
    });

    const closeGame = gameEndedFact.create({
      lobbyId: "banana",
      actorId: 0,
      targetId: 1,
      winnerScore: 120,
      secondScore: 110,
      lastScore: 40,
      margin: 10,
    });
    expect(closeGame).toMatchObject({
      isCloseGame: true,
      isLandslide: false,
      isTie: false,
    });
    expect(
      extractFactParams(closeGame!, { id: 1, name: "Bot-1" }, [
        { id: 0, name: "Alex" },
        { id: 1, name: "Bot-1" },
      ]),
    ).toMatchObject({
      actor: "Alex",
      target: "Bot-1",
      winner_score: 120,
      margin: 10,
    });
  });

  it("validates AFK_REPLACED and STRIKE_RECEIVED facts", () => {
    const afk = afkReplacedFact.create({ lobbyId: "banana", actorId: 2 });
    expect(afk).toEqual({
      type: "AFK_REPLACED",
      lobbyId: "banana",
      actorId: 2,
    });

    expect(
      strikeReceivedFact.create({ lobbyId: "banana", actorId: 0, strikes: 0 }),
    ).toBeNull();

    const strike = strikeReceivedFact.create({
      lobbyId: "banana",
      actorId: 0,
      strikes: 2,
      maxStrikes: 3,
    });
    expect(strike?.isLastWarning).toBe(true);
    expect(
      extractFactParams(strike!, { id: 1, name: "Bot-1" }, [
        { id: 0, name: "Alex" },
        { id: 1, name: "Bot-1" },
      ]),
    ).toMatchObject({
      actor: "Alex",
      strikes: 2,
      max_strikes: 3,
    });
  });
});
