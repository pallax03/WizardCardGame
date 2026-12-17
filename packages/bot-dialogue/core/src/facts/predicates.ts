import type { TrickEndedFact, TrickTarget } from "./types.ts";

/**
 * True when `target` played a high standard/trump card while still needing tricks (Round 2+),
 * and its bid was still reachable before this trick: a steal that changes nothing stays silent.
 */
export function isHighCardTarget(
  round: number,
  trickNumber: number | undefined,
  target: TrickTarget | undefined,
  minRank = 12,
  minTrumpRank = 10,
): boolean {
  const bidStillReachable =
    trickNumber === undefined ||
    target?.bid === undefined ||
    target.bid - (target.tricksWon ?? 0) <= round - trickNumber + 1;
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

/** True when `target` was 1 trick away from making bid and got sniped on the final card of the round. */
export function isBuzzerRuinTarget(
  round: number,
  isLastTrick: boolean,
  isLastCard: boolean,
  target: TrickTarget | undefined,
): boolean {
  return Boolean(
    round >= 3 &&
    isLastTrick &&
    isLastCard &&
    target &&
    target.bid !== undefined &&
    (target.tricksWon ?? 0) === target.bid - 1 &&
    (target.isTrump ||
      (target.card.type === "Standard" && target.card.rank >= 10)),
  );
}

export function isLastTrick(f: TrickEndedFact): boolean {
  return f.trickNumber !== undefined && f.trickNumber === f.round;
}

export function isHighCardSteal(f: TrickEndedFact): boolean {
  return (
    isHighCardTarget(f.round, f.trickNumber, f.target) ||
    isBuzzerRuinTarget(f.round, isLastTrick(f), f.wonOnLastCard, f.target)
  );
}

export function isWinnerJustBusted(f: TrickEndedFact): boolean {
  return f.winnerBid !== undefined && f.winnerTricksWon === f.winnerBid + 1;
}
