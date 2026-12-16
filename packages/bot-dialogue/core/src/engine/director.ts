import type { BotMessage } from "@wizard/protocol";

import { extractFactParams, type ObjectiveFact } from "../facts/index.ts";
import { type AnyScenarioDef, SCENARIOS } from "../scenarios/index.ts";
import { updateEmotionalState } from "./emotion.ts";
import { canSpeakNow } from "./gate.ts";
import type {
  Clock,
  DialogueCatalogPort,
  LobbyContext,
  LobbyMemoryPort,
  LobbyMemoryState,
  Random,
} from "./ports.ts";
import {
  indexLinesByScenario,
  pickLineWithVariety,
  pickWinningCandidate,
} from "./selection.ts";
import { resolveDmTarget, selectActiveSpeakers } from "./speaker.ts";

const MAX_RECENT_LINE_IDS = 30;
const BOT_MESSAGE_TYPE = "bot_message" as const;

export type DialogueDirector = {
  react(fact: ObjectiveFact, lobby: LobbyContext): Promise<BotMessage | null>;
};

export type DialogueDirectorDeps = {
  catalog: DialogueCatalogPort;
  memory: LobbyMemoryPort;
  scenarios?: readonly AnyScenarioDef[];
  cooldownMs?: number;
  minTricksBetweenLines?: number;
  clock?: Clock;
  random?: Random;
};

/**
 * Pure domain orchestrator turning an `ObjectiveFact` into at most one locale-agnostic `BotMessage`.
 */
export function createDialogueDirector(
  deps: DialogueDirectorDeps,
): DialogueDirector {
  const scenarios = deps.scenarios ?? SCENARIOS;
  const cooldownMs = deps.cooldownMs ?? 0;
  const minTricksBetweenLines = deps.minTricksBetweenLines ?? 0;
  const clock = deps.clock ?? (() => Date.now());
  const random = deps.random ?? (() => Math.random());

  return {
    async react(fact, lobby) {
      const speakers = selectActiveSpeakers(fact, lobby);
      if (speakers.length === 0) return null;

      const nowMs = clock();
      const memory = await deps.memory.get(lobby.lobbyId);
      const emotionUpdate = updateEmotionalState(
        fact,
        speakers.map((s) => s.bot.id),
        memory,
      );

      const tricksCounterChanged =
        fact.type === "TRICK_ENDED" && memory.lastSpokenAt !== undefined;
      const nextTricksSinceLastSpoke = tricksCounterChanged
        ? (memory.tricksSinceLastSpoke ?? 0) + 1
        : memory.tricksSinceLastSpoke;

      const nextBaseMemory: LobbyMemoryState = {
        ...memory,
        ...(nextTricksSinceLastSpoke !== undefined
          ? { tricksSinceLastSpoke: nextTricksSinceLastSpoke }
          : {}),
        ...(emotionUpdate.changed ||
        Object.keys(emotionUpdate.botTilt).length > 0
          ? { botTilt: emotionUpdate.botTilt }
          : {}),
        ...(emotionUpdate.changed ||
        Object.keys(emotionUpdate.botGrudge).length > 0
          ? { botGrudge: emotionUpdate.botGrudge }
          : {}),
      };

      const linesByScenario = indexLinesByScenario(
        await deps.catalog.getLines(),
      );
      const best = pickWinningCandidate(
        speakers,
        scenarios,
        linesByScenario,
        fact,
        lobby.players,
        nextBaseMemory,
        random,
      );

      if (
        !best ||
        !canSpeakNow({
          factType: fact.type,
          priority: best.priority,
          lastSpokenAt: memory.lastSpokenAt,
          tricksSinceLastSpoke: nextTricksSinceLastSpoke,
          nowMs,
          cooldownMs,
          minTricksBetweenLines,
        })
      ) {
        if (emotionUpdate.changed || tricksCounterChanged) {
          await deps.memory.save(lobby.lobbyId, nextBaseMemory);
        }
        return null;
      }

      const line = pickLineWithVariety(
        best.eligibleLines,
        memory.recentLineIds,
        random,
      );
      const destinationId = resolveDmTarget(
        line,
        fact,
        best.speaker.bot.id,
        lobby.players,
      );
      const params = extractFactParams(fact, best.speaker.bot, lobby.players);
      if (best.emotion.grudgeOnActor > 0) {
        params.grudge_count = best.emotion.grudgeOnActor;
      }

      await deps.memory.save(lobby.lobbyId, {
        ...nextBaseMemory,
        lastSpokenAt: nowMs,
        lastSpeakerBotId: best.speaker.bot.id,
        tricksSinceLastSpoke: 0,
        recentLineIds: [...memory.recentLineIds, line.lineId].slice(
          -MAX_RECENT_LINE_IDS,
        ),
      });

      return {
        type: BOT_MESSAGE_TYPE,
        playerId: best.speaker.bot.id,
        ...(destinationId !== undefined ? { destinationId } : {}),
        lineId: line.lineId,
        params,
        tone: best.speaker.tone,
        timestamp: new Date(nowMs).toISOString(),
      };
    },
  };
}
