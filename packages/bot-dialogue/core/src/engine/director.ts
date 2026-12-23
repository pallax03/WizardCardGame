import type { BotMessage } from "@wizard/protocol";

import { extractFactParams, type ObjectiveFact } from "../facts/index.ts";
import {
  type AnyScenarioDef,
  type ScenarioLane,
  SCENARIOS,
} from "../scenarios/index.ts";
import { updateEmotionalState } from "./emotion.ts";
import {
  canSpeakNow,
  DEFAULT_CONCEPT_COOLDOWN_MS,
  resolveActiveRoundBudget,
} from "./gate.ts";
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

export type DialogueDecision = {
  message: BotMessage;
  scenarioId: string;
  lane: ScenarioLane;
  tilt: number;
  /** Commits pacing cooldown, budget, and anti-repetition memory (updating message timestamp) only after publish. */
  commit: () => Promise<void>;
};

export type DialogueDirector = {
  react(fact: ObjectiveFact, lobby: LobbyContext): Promise<BotMessage | null>;
  reactWithDecision(
    fact: ObjectiveFact,
    lobby: LobbyContext,
  ): Promise<DialogueDecision | null>;
};

export type DialogueDirectorDeps = {
  catalog: DialogueCatalogPort;
  memory: LobbyMemoryPort;
  scenarios?: readonly AnyScenarioDef[];
  cooldownMs?: number;
  conceptCooldownMs?: number;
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
  const conceptCooldownMs =
    deps.conceptCooldownMs ?? DEFAULT_CONCEPT_COOLDOWN_MS;
  const clock = deps.clock ?? (() => Date.now());
  const random = deps.random ?? (() => Math.random());

  const reactWithDecision = async (
    fact: ObjectiveFact,
    lobby: LobbyContext,
  ): Promise<DialogueDecision | null> => {
    const speakers = selectActiveSpeakers(fact, lobby);
    if (speakers.length === 0) return null;

    const nowMs = clock();
    const memory = await deps.memory.get(lobby.lobbyId);
    const emotionUpdate = updateEmotionalState(
      fact,
      speakers.map((s) => s.bot.id),
      memory,
    );

    const nextBaseMemory: LobbyMemoryState = emotionUpdate.changed
      ? {
          ...memory,
          botTilt: emotionUpdate.botTilt,
          botGrudge: emotionUpdate.botGrudge,
        }
      : memory;
    if (emotionUpdate.changed) {
      await deps.memory.save(lobby.lobbyId, nextBaseMemory);
    }

    if (
      !canSpeakNow({
        factType: fact.type,
        lastSpokenAt: memory.lastSpokenAt,
        nowMs,
        cooldownMs,
        random,
      })
    ) {
      return null;
    }

    const linesByScenario = indexLinesByScenario(await deps.catalog.getLines());
    const best = pickWinningCandidate(
      speakers,
      scenarios,
      linesByScenario,
      fact,
      lobby.players,
      nextBaseMemory,
      nowMs,
      conceptCooldownMs,
      random,
    );
    if (!best) return null;

    const line = pickLineWithVariety(
      best.eligibleLines,
      memory.recentLineIds,
      random,
      best.scenarioId,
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

    const message: BotMessage = {
      type: BOT_MESSAGE_TYPE,
      playerId: best.speaker.bot.id,
      ...(destinationId !== undefined ? { destinationId } : {}),
      lineId: line.lineId,
      params,
      tone: best.speaker.tone,
      timestamp: new Date(nowMs).toISOString(),
    };

    const commit = async (): Promise<void> => {
      const latest = await deps.memory.get(lobby.lobbyId);
      const spokenAt = clock();
      message.timestamp = new Date(spokenAt).toISOString();

      const isGameplayFact =
        fact.type === "BID_PLACED" ||
        fact.type === "CARD_PLAYED" ||
        fact.type === "TRICK_ENDED";

      const nextConceptLastSpokenAt = isGameplayFact
        ? { ...latest.conceptLastSpokenAt, [best.scenarioId]: spokenAt }
        : latest.conceptLastSpokenAt;

      let nextRoundBudget = latest.roundBudget;
      if (
        best.lane === "BANTER" &&
        isGameplayFact &&
        (latest.roundBudget?.round ?? 0) <= fact.round
      ) {
        const active = resolveActiveRoundBudget(latest, fact.round);
        nextRoundBudget =
          fact.type === "BID_PLACED"
            ? { ...active, biddingBanter: active.biddingBanter + 1 }
            : { ...active, playingBanter: active.playingBanter + 1 };
      }

      await deps.memory.save(lobby.lobbyId, {
        ...latest,
        lastSpokenAt: spokenAt,
        lastSpeakerBotId: best.speaker.bot.id,
        ...(nextConceptLastSpokenAt
          ? { conceptLastSpokenAt: nextConceptLastSpokenAt }
          : {}),
        ...(nextRoundBudget ? { roundBudget: nextRoundBudget } : {}),
        recentLineIds: [...latest.recentLineIds, line.lineId].slice(
          -MAX_RECENT_LINE_IDS,
        ),
      });
    };

    return {
      message,
      scenarioId: best.scenarioId,
      lane: best.lane,
      tilt: best.emotion.tilt,
      commit,
    };
  };

  return {
    reactWithDecision,
    async react(fact, lobby) {
      const decision = await reactWithDecision(fact, lobby);
      if (!decision) return null;
      await decision.commit();
      return decision.message;
    },
  };
}
