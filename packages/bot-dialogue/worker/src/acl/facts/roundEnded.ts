import { roundEndedFact } from "@wizard/bot-dialogue";

import type { EventHandlerMap } from "../types.ts";

export const roundEndedHandlers: EventHandlerMap = {
  RoundScored(lobbyId, state, event) {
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

    const round = summaries.reduce((max, s) => Math.max(max, s.round), 0);
    if (round < 1) {
      return { nextState: state, action: { kind: "ignore" } };
    }

    const byScoreDesc = [...summaries].sort(
      (a, b) => b.currScore - a.currScore,
    );
    const leader = byScoreDesc[0];
    const second = byScoreDesc[1] ?? leader;
    const leaderMargin = Math.max(0, leader.currScore - second.currScore);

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

    const leadChanged =
      state.lastLeaderId !== null && state.lastLeaderId !== leader.playerId;

    const fact = roundEndedFact.create({
      lobbyId,
      round,
      actorId,
      ...(targetId !== undefined ? { targetId } : {}),
      topGain: topPlayer.delta,
      worstLoss: worstPlayer.delta,
      bustedCount,
      hitCount,
      allHit: hitCount === summaries.length,
      allBusted: bustedCount === summaries.length,
      leadChanged,
      leaderId: leader.playerId,
      leaderScore: leader.currScore,
      leaderMargin,
    });

    return {
      nextState: { ...state, lastLeaderId: leader.playerId },
      action: fact ? { kind: "fact", fact } : { kind: "ignore" },
    };
  },
};
