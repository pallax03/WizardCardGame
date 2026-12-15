import type { BotMessage } from "@wizard/protocol";

import { getBotEmotion, updateEmotionalState } from "./emotion.ts";
import {
  extractFactParams,
  type ObjectiveFact,
  resolveBotRole,
} from "./facts/index.ts";
import { scoreCandidate, silenceThreshold } from "./pacing.ts";
import type {
  Clock,
  DialogueCatalogPort,
  LobbyContext,
  LobbyMemoryPort,
  LobbyMemoryState,
  Random,
} from "./ports.ts";
import {
  type BotEmotionSnapshot,
  type DialogueLine,
  type DialogueRule,
  matchesRule,
} from "./rules.ts";
import {
  resolveDmTarget,
  selectActiveSpeakers,
  type Speaker,
} from "./speaker.ts";

const MAX_RECENT_LINE_IDS = 30;
const BOT_MESSAGE_TYPE = "bot_message" as const;

export type DialogueDirector = {
  react(fact: ObjectiveFact, lobby: LobbyContext): Promise<BotMessage | null>;
};

export type DialogueDirectorDeps = {
  catalog: DialogueCatalogPort;
  memory: LobbyMemoryPort;
  cooldownMs?: number;
  clock?: Clock;
  random?: Random;
};

type SpeakerCandidate = {
  speaker: Speaker;
  emotion: BotEmotionSnapshot;
  eligibleLines: readonly DialogueLine[];
  score: number;
};

/**
 * Pure domain orchestrator turning an `ObjectiveFact` into at most one locale-agnostic `BotMessage`.
 */
export function createDialogueDirector(
  deps: DialogueDirectorDeps,
): DialogueDirector {
  const tauMs = deps.cooldownMs ?? 0;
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

      const nextEmotionMemory: LobbyMemoryState = {
        ...memory,
        ...(emotionUpdate.changed ||
        Object.keys(emotionUpdate.botTilt).length > 0
          ? { botTilt: emotionUpdate.botTilt }
          : {}),
        ...(emotionUpdate.changed ||
        Object.keys(emotionUpdate.botGrudge).length > 0
          ? { botGrudge: emotionUpdate.botGrudge }
          : {}),
      };

      const rules = await deps.catalog.getRules();
      const best = pickWinningCandidate(
        speakers,
        rules,
        fact,
        nextEmotionMemory,
        nowMs,
        tauMs,
        random,
      );

      const threshold = silenceThreshold(memory.lastSpokenAt, nowMs, tauMs);
      if (!best || best.score < threshold) {
        if (emotionUpdate.changed) {
          await deps.memory.save(lobby.lobbyId, nextEmotionMemory);
        }
        return null;
      }

      const line = pickLineWithIntensityAndVariety(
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
        ...nextEmotionMemory,
        lastSpokenAt: nowMs,
        lastSpokenByBot: {
          ...memory.lastSpokenByBot,
          [String(best.speaker.bot.id)]: nowMs,
        },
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

function pickWinningCandidate(
  speakers: readonly Speaker[],
  rules: readonly DialogueRule[],
  fact: ObjectiveFact,
  memory: LobbyMemoryState,
  nowMs: number,
  tauMs: number,
  random: Random,
): SpeakerCandidate | null {
  let best: SpeakerCandidate | null = null;

  for (const speaker of speakers) {
    const emotion = getBotEmotion(speaker.bot.id, fact.actorId, memory);
    const maxIntensity = Math.min(3, emotion.tilt + 1);
    const picked = pickBestRuleForSpeaker(
      rules,
      fact,
      speaker,
      emotion,
      maxIntensity,
      random,
    );
    if (!picked) continue;

    const score = scoreCandidate({
      priority: picked.priority,
      role: resolveBotRole(fact, speaker.bot.id),
      lastSpokenAtByBot: memory.lastSpokenByBot?.[String(speaker.bot.id)],
      nowMs,
      tauMs,
      random,
    });

    if (!best || score > best.score) {
      best = {
        speaker,
        emotion,
        eligibleLines: picked.eligibleLines,
        score,
      };
    }
  }

  return best;
}

function pickBestRuleForSpeaker(
  rules: readonly DialogueRule[],
  fact: ObjectiveFact,
  speaker: Speaker,
  emotion: BotEmotionSnapshot,
  maxIntensity: number,
  random: Random,
): { priority: number; eligibleLines: readonly DialogueLine[] } | null {
  const candidates: Array<{
    priority: number;
    specificity: number;
    eligibleLines: readonly DialogueLine[];
  }> = [];

  for (const rule of rules) {
    if (!matchesRule(rule, fact, speaker.bot.id, emotion)) continue;
    const eligibleLines = rule.lines.filter(
      (line) => line.tone === speaker.tone && line.intensity <= maxIntensity,
    );
    if (eligibleLines.length > 0) {
      candidates.push({
        priority: rule.priority,
        specificity: Object.keys(rule.where).length,
        eligibleLines,
      });
    }
  }

  if (candidates.length === 0) return null;

  const maxPriority = candidates.reduce(
    (max, item) => Math.max(max, item.priority),
    0,
  );
  const topPriority = candidates.filter(
    (item) => item.priority === maxPriority,
  );
  const maxSpecificity = topPriority.reduce(
    (max, item) => Math.max(max, item.specificity),
    0,
  );
  const best = topPriority.filter(
    (item) => item.specificity === maxSpecificity,
  );
  const chosen =
    best[Math.min(Math.floor(random() * best.length), best.length - 1)];
  return {
    priority: chosen.priority,
    eligibleLines: chosen.eligibleLines,
  };
}

function pickLineWithIntensityAndVariety(
  eligibleLines: readonly DialogueLine[],
  recentLineIds: readonly string[],
  random: Random,
): DialogueLine {
  const peakIntensity = eligibleLines.reduce(
    (max, line) => Math.max(max, line.intensity),
    1,
  );
  const peakLines = eligibleLines.filter(
    (line) => line.intensity === peakIntensity,
  );
  const recentSet = new Set(recentLineIds);
  const freshPeak = peakLines.filter((line) => !recentSet.has(line.lineId));
  const freshAny = eligibleLines.filter((line) => !recentSet.has(line.lineId));
  const pool =
    freshPeak.length > 0
      ? freshPeak
      : freshAny.length > 0
        ? freshAny
        : peakLines;
  const idx = Math.floor(random() * pool.length);
  return pool[Math.min(idx, pool.length - 1)];
}
