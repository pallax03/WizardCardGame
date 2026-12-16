import type { WizardEvent } from "@wizard/protocol";

import type { AclResult } from "./reduce.ts";
import type { MatchState } from "./state.ts";

export function reduceBidPlaced(
  state: MatchState,
  event: Extract<WizardEvent, { action: "BidPlaced" }>,
): AclResult {
  if (state.round === undefined) {
    return { nextState: state, action: { kind: "ignore" } };
  }
  const bid = event.fields.bid;
  if (bid < 0 || bid > state.round) {
    return { nextState: state, action: { kind: "ignore" } };
  }
  const bidsBefore = state.bidding.total;
  const count = state.bidding.count + 1;
  const total = bidsBefore + bid;
  const isHighestBidSoFar = state.bidding.count > 0 && bid > state.bidding.max;
  const max = Math.max(state.bidding.max, bid);
  const isLastBidder =
    state.playerCount !== undefined && count >= state.playerCount;
  const candidateForbidden = state.round - bidsBefore;
  const forbiddenBid =
    isLastBidder && candidateForbidden >= 0 && candidateForbidden <= state.round
      ? candidateForbidden
      : undefined;
  const bidsByPlayer = {
    ...state.bidsByPlayer,
    [String(event.playerId)]: bid,
  };

  return {
    nextState: {
      ...state,
      bidding: { count, total, max },
      bidsByPlayer,
    },
    action: {
      kind: "fact",
      fact: {
        type: "BID_PLACED",
        actorId: event.playerId,
        bid,
        round: state.round,
        bidsBefore,
        totalBidsSoFar: total,
        ...(forbiddenBid !== undefined ? { forbiddenBid } : {}),
        isLastBidder,
        isHighestBidSoFar,
        bidsByPlayer,
      },
    },
  };
}

export function reduceRoundScored(
  state: MatchState,
  event: Extract<WizardEvent, { action: "RoundScored" }>,
): AclResult {
  const { playersIds, scoreboard } = event.fields;
  if (playersIds.length === 0) {
    return { nextState: state, action: { kind: "ignore" } };
  }

  const summaries = playersIds.map((playerId) => {
    const entries = scoreboard[String(playerId)] ?? [];
    const curr = entries.at(-1);
    const prev = entries.at(-2);
    const currScore = curr?.score ?? 0;
    const prevScore = prev?.score ?? 0;
    return {
      playerId,
      round: curr?.round ?? state.round ?? entries.length,
      currScore,
      delta: currScore - prevScore,
    };
  });

  const round = Math.max(...summaries.map((s) => s.round), 0);
  if (round < 1) {
    return { nextState: state, action: { kind: "ignore" } };
  }

  const byScoreDesc = [...summaries].sort((a, b) => b.currScore - a.currScore);
  const leader = byScoreDesc[0];
  const byDeltaDesc = [...summaries].sort((a, b) => b.delta - a.delta);
  const topPlayer = byDeltaDesc[0];
  const worstPlayer = byDeltaDesc[byDeltaDesc.length - 1];
  const hitCount = summaries.filter((s) => s.delta > 0).length;
  const bustedCount = summaries.filter((s) => s.delta < 0).length;
  const actorId = topPlayer.delta > 0 ? topPlayer.playerId : leader.playerId;
  const targetId =
    worstPlayer.delta < 0 && worstPlayer.playerId !== actorId
      ? worstPlayer.playerId
      : undefined;

  return {
    nextState: state,
    action: {
      kind: "fact",
      fact: {
        type: "ROUND_ENDED",
        round,
        actorId,
        ...(targetId !== undefined ? { targetId } : {}),
        topGain: topPlayer.delta,
        worstLoss: worstPlayer.delta,
        bustedCount,
        hitCount,
        allBusted: bustedCount === summaries.length,
        leaderId: leader.playerId,
        leaderScore: leader.currScore,
      },
    },
  };
}

export function reduceGameEnded(
  event: Extract<WizardEvent, { action: "GameEnded" }>,
): AclResult {
  const { playersIds, finalScores } = event.fields;
  if (playersIds.length === 0) {
    return { nextState: null, action: { kind: "match_ended" } };
  }

  const standings = playersIds
    .map((playerId) => ({
      playerId,
      score: finalScores[String(playerId)]?.at(-1)?.score ?? 0,
    }))
    .sort((a, b) => b.score - a.score);

  const winner = standings[0];
  const second = standings[1] ?? winner;
  const last = standings[standings.length - 1];
  const targetId =
    last.playerId !== winner.playerId ? last.playerId : undefined;

  return {
    nextState: null,
    action: {
      kind: "fact",
      fact: {
        type: "GAME_ENDED",
        actorId: winner.playerId,
        ...(targetId !== undefined ? { targetId } : {}),
        winnerScore: winner.score,
        lastScore: last.score,
        margin: Math.max(0, winner.score - second.score),
      },
    },
  };
}
