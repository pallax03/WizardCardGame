import type { LobbyPlayer } from "@wizard/protocol";
import { describe, expect, it } from "vitest";

import {
  type BidPlacedFact,
  type CardPlayedFact,
  extractFactParams,
  type GameEndedFact,
  getFactTargetId,
  isBoldBid,
  isContractKillingSteal,
  isHighCardTarget,
  isSavedFromBust,
  isWinnerJustBusted,
  isWizardSelfBust,
  resolveBotRole,
  type RoundEndedFact,
  type StrikeReceivedFact,
  type TrickEndedFact,
} from "../src/index.ts";

const players: LobbyPlayer[] = [
  { id: 0, name: "Alex", difficulty: null, isOnline: true },
  { id: 1, name: "Bot-1", difficulty: "Hard", botTone: "Toxic" },
  { id: 2, name: "Bot-2", difficulty: "Dumb", botTone: "Friendly" },
];

describe("Facts helpers, predicates, and param extraction", () => {
  it("silences steals when the victim's bid is already mathematically unreachable (dead contract)", () => {
    const target = {
      playerId: 1,
      card: { type: "Standard" as const, rank: 13, color: "Red" as const },
      isTrump: false,
      bid: 3,
      tricksWon: 0,
    };
    // Round 4, trick 2 -> 3 tricks left (2, 3, 4), needs 3 -> still reachable.
    expect(isHighCardTarget(4, 2, target)).toBe(true);
    // Round 4, trick 3 -> 2 tricks left (3, 4), needs 3 -> mathematically dead -> silent!
    expect(isHighCardTarget(4, 3, target)).toBe(false);
    // Round 4, trick 2, already met bid (3/3) -> silent!
    expect(isHighCardTarget(4, 2, { ...target, tricksWon: 3 })).toBe(false);
    // Low off-suit card -> silent!
    expect(
      isHighCardTarget(4, 2, {
        ...target,
        card: { type: "Standard", rank: 9, color: "Red" },
      }),
    ).toBe(false);
    // Trump 8+ -> counts!
    expect(
      isHighCardTarget(4, 2, {
        ...target,
        card: { type: "Standard", rank: 8, color: "Blue" },
        isTrump: true,
      }),
    ).toBe(true);
    // Standard 11+ -> counts!
    expect(
      isHighCardTarget(4, 2, {
        ...target,
        card: { type: "Standard", rank: 11, color: "Red" },
      }),
    ).toBe(true);
  });

  it("detects bold bids, contract-killing steals, saved-from-bust, and self-bust predicates", () => {
    expect(isBoldBid(1, 1)).toBe(false);
    expect(isBoldBid(2, 2)).toBe(true);
    expect(isBoldBid(3, 3)).toBe(true);
    expect(isBoldBid(3, 2)).toBe(false);
    expect(isBoldBid(4, 3)).toBe(true);
    expect(isBoldBid(4, 2)).toBe(false);
    expect(isBoldBid(5, 4)).toBe(true);
    expect(isBoldBid(5, 3)).toBe(false);
    expect(isBoldBid(6, 4)).toBe(true);
    expect(isBoldBid(6, 3)).toBe(false);

    // Round 6, trick 5 (2 tricks left) with 2/4 -> losing this trick mathematically kills the bid!
    const mustWinTarget = {
      playerId: 1,
      card: { type: "Standard" as const, rank: 13, color: "Red" as const },
      isTrump: false,
      bid: 4,
      tricksWon: 2,
    };
    expect(isContractKillingSteal(6, 5, mustWinTarget)).toBe(true);
    expect(isContractKillingSteal(6, 4, mustWinTarget)).toBe(false);
    expect(isContractKillingSteal(6, 6, mustWinTarget)).toBe(false);

    const saved: TrickEndedFact = {
      type: "TRICK_ENDED",
      actorId: 1,
      round: 4,
      trickNumber: 3,
      winnerBid: 2,
      winnerTricksWon: 2,
      winningCard: { type: "Wizard", id: 1 },
      winningCardIsTrump: false,
      target: {
        playerId: 0,
        card: { type: "Standard", rank: 12, color: "Red" },
        isTrump: false,
        bid: 1,
        tricksWon: 1,
      },
    };
    expect(isSavedFromBust(saved)).toBe(true);
    expect(isWinnerJustBusted(saved)).toBe(false);
    expect(isWinnerJustBusted({ ...saved, winnerTricksWon: 3 })).toBe(true);
    // Wizard self-bust triggers even in Round 2 at 2/0 (already busted)!
    expect(
      isWizardSelfBust({
        ...saved,
        round: 2,
        winnerBid: 0,
        winnerTricksWon: 2,
      }),
    ).toBe(true);
    expect(isWizardSelfBust(saved)).toBe(false);
  });

  it("resolves target IDs, roles, and extracts flat {snake_case} params across all fact types", () => {
    const bot = players[1];

    const card: CardPlayedFact = {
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
    expect(getFactTargetId(card)).toBe(1);
    expect(resolveBotRole(card, 0)).toBe("ACTOR");
    expect(resolveBotRole(card, 1)).toBe("TARGET");
    expect(resolveBotRole(card, 2)).toBe("SPECTATOR");
    expect(extractFactParams(card, bot, players)).toEqual({
      bot_name: "Bot-1",
      actor: "Alex",
      round: 4,
      wizard_count: 1,
      winning_card_kind: "WIZARD",
      target: "Bot-1",
      target_card_kind: "STANDARD",
      target_card_rank: 13,
      target_card_color: "Red",
    });

    const bid: BidPlacedFact = {
      type: "BID_PLACED",
      actorId: 0,
      bid: 4,
      round: 5,
    };
    expect(extractFactParams(bid, bot, players)).toEqual({
      bot_name: "Bot-1",
      actor: "Alex",
      bid: 4,
      round: 5,
    });

    const round: RoundEndedFact = {
      type: "ROUND_ENDED",
      round: 5,
      actorId: 0,
      targetId: 2,
      topGain: 50,
      worstLoss: -20,
      bustedCount: 1,
      hitCount: 2,
    };
    expect(extractFactParams(round, bot, players)).toEqual({
      bot_name: "Bot-1",
      actor: "Alex",
      round: 5,
      top_gain: 50,
      worst_loss: -20,
      target: "Bot-2",
    });

    const game: GameEndedFact = {
      type: "GAME_ENDED",
      actorId: 0,
      targetId: 2,
      winnerScore: 150,
      margin: 25,
    };
    expect(extractFactParams(game, bot, players)).toEqual({
      bot_name: "Bot-1",
      actor: "Alex",
      winner_score: 150,
      margin: 25,
      target: "Bot-2",
    });

    const strike: StrikeReceivedFact = {
      type: "STRIKE_RECEIVED",
      actorId: 0,
      strikes: 2,
      maxStrikes: 3,
    };
    expect(extractFactParams(strike, bot, players)).toEqual({
      bot_name: "Bot-1",
      actor: "Alex",
      strikes: 2,
      max_strikes: 3,
    });
  });
});
