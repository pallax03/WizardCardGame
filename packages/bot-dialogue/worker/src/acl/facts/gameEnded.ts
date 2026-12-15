import { gameEndedFact } from "@wizard/bot-dialogue";

import type { EventHandlerMap } from "../types.ts";

export const gameEndedHandlers: EventHandlerMap = {
  GameEnded(lobbyId, _state, event) {
    const { playersIds, finalScores } = event.fields;
    if (playersIds.length === 0) {
      return { nextState: null, action: { kind: "match_ended", lobbyId } };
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

    const fact = gameEndedFact.create({
      lobbyId,
      actorId: winner.playerId,
      ...(targetId !== undefined ? { targetId } : {}),
      winnerScore: winner.score,
      secondScore: second.score,
      lastScore: last.score,
      margin: Math.max(0, winner.score - second.score),
    });

    return {
      nextState: null,
      action: fact ? { kind: "fact", fact } : { kind: "match_ended", lobbyId },
    };
  },
};
