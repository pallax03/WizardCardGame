import type { ObjectiveFact } from "./facts/index.ts";
import type { LobbyMemoryState } from "./ports.ts";
import type { BotEmotionSnapshot } from "./rules.ts";

export const MAX_TILT = 3;

export type EmotionalStateUpdate = {
  botTilt: Record<string, number>;
  botGrudge: Record<string, Record<string, number>>;
  changed: boolean;
};

function cloneGrudge(
  source: Record<string, Record<string, number>> | undefined,
): Record<string, Record<string, number>> {
  const copy: Record<string, Record<string, number>> = {};
  if (!source) return copy;
  for (const [botId, opponents] of Object.entries(source)) {
    copy[botId] = { ...opponents };
  }
  return copy;
}

/**
 * Purely updates per-bot `tilt` (0..3) and `grudge[opponent]` counters from gameplay facts.
 */
export function updateEmotionalState(
  fact: ObjectiveFact,
  activeBotIds: readonly number[],
  memory: Pick<LobbyMemoryState, "botTilt" | "botGrudge">,
): EmotionalStateUpdate {
  const botTilt: Record<string, number> = { ...memory.botTilt };
  const botGrudge = cloneGrudge(memory.botGrudge);
  const activeSet = new Set(activeBotIds);
  let changed = false;

  const addTilt = (botId: number | undefined, delta: number): void => {
    if (botId === undefined || !activeSet.has(botId)) return;
    const key = String(botId);
    const prev = botTilt[key] ?? 0;
    const next = Math.max(0, Math.min(MAX_TILT, prev + delta));
    if (next !== prev) {
      botTilt[key] = next;
      changed = true;
    }
  };

  const addGrudge = (
    botId: number | undefined,
    opponentId: number | undefined,
  ): void => {
    if (
      botId === undefined ||
      opponentId === undefined ||
      botId === opponentId ||
      !activeSet.has(botId)
    ) {
      return;
    }
    const botKey = String(botId);
    const oppKey = String(opponentId);
    const map = botGrudge[botKey] ?? {};
    map[oppKey] = (map[oppKey] ?? 0) + 1;
    botGrudge[botKey] = map;
    changed = true;
  };

  switch (fact.type) {
    case "TRICK_ENDED": {
      if (fact.isSteal && fact.target) {
        addTilt(fact.target.playerId, 1);
        addGrudge(fact.target.playerId, fact.actorId);
      }
      if (fact.winnerJustBusted) {
        addTilt(fact.actorId, 2);
      } else if (fact.winnerHitBid) {
        addTilt(fact.actorId, -1);
      }
      break;
    }
    case "ROUND_ENDED": {
      if (fact.targetId !== undefined && fact.worstLoss < 0) {
        addTilt(fact.targetId, 1);
      }
      if (fact.topGain > 0) {
        addTilt(fact.actorId, -1);
      }
      for (const botId of activeBotIds) {
        if (botId === fact.targetId || botId === fact.actorId) continue;
        if ((botTilt[String(botId)] ?? 0) >= 2) {
          addTilt(botId, -1);
        }
      }
      break;
    }
    case "STRIKE_RECEIVED": {
      if (fact.isLastWarning) {
        for (const botId of activeBotIds) {
          if (botId !== fact.actorId) addTilt(botId, 1);
        }
      }
      break;
    }
    default:
      break;
  }

  return { botTilt, botGrudge, changed };
}

/** Reads a bot's current tilt and grudge toward `actorId` (0 when absent). */
export function getBotEmotion(
  botId: number,
  actorId: number | undefined,
  memory: Pick<LobbyMemoryState, "botTilt" | "botGrudge">,
): BotEmotionSnapshot {
  const botKey = String(botId);
  return {
    tilt: memory.botTilt?.[botKey] ?? 0,
    grudgeOnActor:
      actorId !== undefined
        ? (memory.botGrudge?.[botKey]?.[String(actorId)] ?? 0)
        : 0,
  };
}
