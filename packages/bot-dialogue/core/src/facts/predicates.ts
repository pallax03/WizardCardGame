import type { TrickEndedFact, TrickTarget } from "./types.ts";

/**
 * True for a rare ambitious bid: 2/2 in R2 or >= 3 & >= 65% in R3+ (3/3, 3/4, 4/5, 4/6...).
 */
export function isBoldBid(round: number, bid: number): boolean {
  return (
    (round === 2 && bid === 2) ||
    (round >= 3 && bid >= 3 && bid / round >= 0.65)
  );
}

function remainingBidState(
  round: number,
  trickNumber: number | undefined,
  target: TrickTarget | undefined,
): { needed: number; remaining: number } | null {
  if (trickNumber === undefined || target?.bid === undefined) return null;
  return {
    needed: target.bid - (target.tricksWon ?? 0),
    remaining: round - trickNumber + 1,
  };
}

/**
 * True when `target` played a high standard/trump card while still needing tricks (Round 2+),
 * and its bid was still mathematically reachable before this trick (dead-contract silence guard).
 */
export function isHighCardTarget(
  round: number,
  trickNumber: number | undefined,
  target: TrickTarget | undefined,
  minRank = 11,
  minTrumpRank = 8,
): boolean {
  const bidState = remainingBidState(round, trickNumber, target);
  const bidStillReachable = !bidState || bidState.needed <= bidState.remaining;
  return Boolean(
    round >= 2 &&
    target &&
    bidStillReachable &&
    (target.bid === undefined || (target.tricksWon ?? 0) < target.bid) &&
    target.card.type === "Standard" &&
    (target.card.rank >= minRank ||
      (target.isTrump && target.card.rank >= minTrumpRank)),
  );
}

/**
 * True when losing this exact trick mathematically kills `target`'s bid
 * (`needed === remaining`, e.g. 2/4 with 2 tricks left).
 */
export function isContractKillingSteal(
  round: number,
  trickNumber: number | undefined,
  target: TrickTarget | undefined,
): boolean {
  const bidState = remainingBidState(round, trickNumber, target);
  return Boolean(
    bidState && bidState.needed > 0 && bidState.needed === bidState.remaining,
  );
}

/** True when `target` was at exact bid and about to bust with a high card until overtaken. */
export function isSavedFromBust(f: TrickEndedFact): boolean {
  return Boolean(
    f.round >= 2 &&
    f.target &&
    f.target.bid !== undefined &&
    (f.target.tricksWon ?? 0) === f.target.bid &&
    f.target.card.type === "Standard" &&
    (f.target.card.rank >= 11 || (f.target.isTrump && f.target.card.rank >= 9)),
  );
}

export function isWinnerJustBusted(f: TrickEndedFact): boolean {
  return f.winnerBid !== undefined && f.winnerTricksWon === f.winnerBid + 1;
}

/** True when winning with a Wizard pushes (or keeps) the winner over bid in any round. */
export function isWizardSelfBust(f: TrickEndedFact): boolean {
  return (
    f.winningCard.type === "Wizard" &&
    f.winnerBid !== undefined &&
    f.winnerTricksWon > f.winnerBid
  );
}
