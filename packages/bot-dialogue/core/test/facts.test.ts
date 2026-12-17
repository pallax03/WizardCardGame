import type { LobbyPlayer } from "@wizard/protocol";
import { describe, expect, it } from "vitest";

import {
  extractFactParams,
  getFactTargetId,
  isBuzzerRuinTarget,
  isHighCardTarget,
  type ObjectiveFact,
  resolveBotRole,
} from "../src/index.ts";

const players: LobbyPlayer[] = [
  { id: 0, name: "Alex", difficulty: null, isOnline: true },
  { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Friendly" },
  { id: 2, name: "Bot-2", difficulty: "Dumb", botTone: "Toxic" },
];
const bot1 = players[1];

describe("ObjectiveFact helpers and parameter extraction", () => {
  it("resolves bot perspective roles (ACTOR, TARGET, SPECTATOR)", () => {
    const trick: ObjectiveFact = {
      type: "TRICK_ENDED",
      actorId: 1,
      round: 3,
      winnerTricksWon: 1,
      winningCard: { type: "Wizard", id: 1 },
      winningCardIsTrump: false,
      wonOnLastCard: false,
      othersStillNeedTricks: false,
      otherBustedCount: 0,
      target: {
        playerId: 2,
        card: { type: "Standard", rank: 13, color: "Red" },
        isTrump: false,
      },
    };
    expect(resolveBotRole(trick, 1)).toBe("ACTOR");
    expect(resolveBotRole(trick, 2)).toBe("TARGET");
    expect(resolveBotRole(trick, 99)).toBe("SPECTATOR");
    expect(getFactTargetId(trick)).toBe(2);
  });

  it("extracts BID_PLACED params including forbidden_bid and overbid_delta", () => {
    const bid: ObjectiveFact = {
      type: "BID_PLACED",
      actorId: 2,
      bid: 3,
      round: 4,
      bidsBefore: 4,
      totalBidsSoFar: 7,
      forbiddenBid: 0,
      isLastBidder: true,
      isHighestBidSoFar: true,
      bidsByPlayer: { "0": 1, "1": 0, "2": 3 },
    };
    expect(extractFactParams(bid, bot1, players)).toEqual({
      bot_name: "Bot-1",
      actor: "Bot-2",
      bid: 3,
      round: 4,
      total_bids_so_far: 7,
      overbid_delta: 3,
      forbidden_bid: 0,
    });
  });

  it("extracts CARD_PLAYED and TRICK_ENDED params with target card details", () => {
    const played: ObjectiveFact = {
      type: "CARD_PLAYED",
      actorId: 1,
      round: 4,
      trickNumber: 2,
      isLastCard: false,
      card: { type: "Wizard", id: 2 },
      isWinningCard: true,
      wizardCount: 1,
      actorWizardsWon: 2,
      actorBid: 2,
      actorTricksWon: 1,
      target: {
        playerId: 0,
        card: { type: "Standard", rank: 12, color: "Red" },
        isTrump: false,
      },
    };
    expect(extractFactParams(played, bot1, players)).toMatchObject({
      round: 4,
      target: "Alex",
      winning_card_kind: "WIZARD",
      target_card_rank: 12,
      target_card_color: "Red",
      winner_wizards_won: 2,
    });

    const trick: ObjectiveFact = {
      type: "TRICK_ENDED",
      actorId: 0,
      round: 3,
      winnerBid: 1,
      winnerTricksWon: 2,
      winningCard: { type: "Standard", rank: 11, color: "Blue" },
      winningCardIsTrump: true,
      wonOnLastCard: true,
      othersStillNeedTricks: true,
      otherBustedCount: 0,
    };
    expect(extractFactParams(trick, bot1, players)).toMatchObject({
      actor: "Alex",
      round: 3,
      winner_bid: 1,
      winner_tricks_won: 2,
      winning_card_rank: 11,
      winning_card_color: "Blue",
    });
  });

  it("evaluates shared high-card and buzzer-ruin predicates", () => {
    const target = {
      playerId: 1,
      card: { type: "Standard" as const, rank: 12, color: "Red" as const },
      isTrump: false,
      bid: 1,
      tricksWon: 0,
    };
    expect(isHighCardTarget(1, undefined, target)).toBe(false);
    expect(isHighCardTarget(2, undefined, target)).toBe(true);
    expect(isBuzzerRuinTarget(3, true, true, target)).toBe(true);
    expect(isBuzzerRuinTarget(3, false, true, target)).toBe(false);
  });

  it("ignores high-card steals once the victim's bid is unreachable", () => {
    const needsTwo = {
      playerId: 1,
      card: { type: "Standard" as const, rank: 13, color: "Red" as const },
      isTrump: false,
      bid: 2,
      tricksWon: 0,
    };
    // Round 4, trick 3: 2 tricks left including this one, bid still reachable.
    expect(isHighCardTarget(4, 3, needsTwo)).toBe(true);
    // Round 4, trick 4: only 1 trick left, bid of 2 is already dead.
    expect(isHighCardTarget(4, 4, needsTwo)).toBe(false);
  });
});
