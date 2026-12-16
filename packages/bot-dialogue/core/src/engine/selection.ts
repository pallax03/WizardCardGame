import type { LobbyPlayer } from "@wizard/protocol";

import {
  getFactTargetId,
  type ObjectiveFact,
  resolveBotRole,
} from "../facts/index.ts";
import {
  type AnyScenarioDef,
  type BotEmotionSnapshot,
  type DialogueLine,
  matchesScenario,
  SCENARIO_TIER,
  type ScenarioContext,
  type SpeakerVoice,
} from "../scenarios/index.ts";
import { getBotEmotion } from "./emotion.ts";
import type { LobbyMemoryState, Random } from "./ports.ts";
import { resolveDmTarget, type Speaker } from "./speaker.ts";

export type SpeakerCandidate = {
  speaker: Speaker;
  emotion: BotEmotionSnapshot;
  priority: number;
  eligibleLines: readonly DialogueLine[];
  score: number;
};

export type ScoreCandidateInput = {
  priority: number;
  voice: SpeakerVoice;
  involvesHuman: boolean;
  isLastSpeaker: boolean;
  random: Random;
};

/**
 * Computes a pure domain score for `(bot, scenario)` combining priority, 1st-person involvement,
 * human focus, speaker rotation, and tie-break jitter.
 */
export function scoreCandidate(input: ScoreCandidateInput): number {
  const roleBonus =
    input.voice === "TARGET" ? 14 : input.voice === "ACTOR" ? 9 : 0;
  const humanBonus = input.involvesHuman ? 8 : 0;
  const repeatPenalty = input.isLastSpeaker ? 20 : 0;
  const jitter = (input.random() - 0.5) * 2;
  return input.priority + roleBonus + humanBonus - repeatPenalty + jitter;
}

/** Indexes active lines by their `scenarioId` (1:N). */
export function indexLinesByScenario(
  lines: readonly DialogueLine[],
): ReadonlyMap<string, readonly DialogueLine[]> {
  const byScenario = new Map<string, DialogueLine[]>();
  for (const line of lines) {
    const bucket = byScenario.get(line.scenarioId);
    if (bucket) {
      bucket.push(line);
    } else {
      byScenario.set(line.scenarioId, [line]);
    }
  }
  return byScenario;
}

function isHumanPlayerId(
  id: number | undefined,
  players: readonly LobbyPlayer[],
): boolean {
  return id !== undefined && players.some((p) => p.id === id && !p.difficulty);
}

const pickRandom = <T>(items: readonly T[], random: Random): T =>
  items[Math.min(Math.floor(random() * items.length), items.length - 1)];

function pickScenarioForSpeaker(
  scenarios: readonly AnyScenarioDef[],
  linesByScenario: ReadonlyMap<string, readonly DialogueLine[]>,
  fact: ObjectiveFact,
  speaker: Speaker,
  ctx: ScenarioContext,
  players: readonly LobbyPlayer[],
  maxIntensity: number,
  random: Random,
): {
  priority: number;
  voice: SpeakerVoice;
  eligibleLines: readonly DialogueLine[];
} | null {
  const candidates: Array<{
    priority: number;
    voice: SpeakerVoice;
    eligibleLines: readonly DialogueLine[];
  }> = [];

  for (const scenario of scenarios) {
    if (!matchesScenario(scenario, fact, ctx)) continue;
    const scenarioLines = linesByScenario.get(scenario.id);
    if (!scenarioLines) continue;

    const eligibleLines = scenarioLines.filter(
      (line) =>
        line.tone === speaker.tone &&
        line.intensity <= maxIntensity &&
        (line.delivery === "public" ||
          resolveDmTarget(line, fact, speaker.bot.id, players) !== undefined),
    );
    if (eligibleLines.length > 0) {
      candidates.push({
        priority: SCENARIO_TIER[scenario.tier],
        voice: scenario.voice,
        eligibleLines,
      });
    }
  }

  if (candidates.length === 0) return null;

  const maxPriority = Math.max(...candidates.map((item) => item.priority));
  return pickRandom(
    candidates.filter((item) => item.priority === maxPriority),
    random,
  );
}

/** Picks the highest-scoring `(bot, scenario)` candidate for `fact`. */
export function pickWinningCandidate(
  speakers: readonly Speaker[],
  scenarios: readonly AnyScenarioDef[],
  linesByScenario: ReadonlyMap<string, readonly DialogueLine[]>,
  fact: ObjectiveFact,
  players: readonly LobbyPlayer[],
  memory: LobbyMemoryState,
  random: Random,
): SpeakerCandidate | null {
  let best: SpeakerCandidate | null = null;
  const actorIsHuman = isHumanPlayerId(fact.actorId, players);
  const targetIsHuman = isHumanPlayerId(getFactTargetId(fact), players);
  const involvesHuman = actorIsHuman || targetIsHuman;

  for (const speaker of speakers) {
    const emotion = getBotEmotion(speaker.bot.id, fact.actorId, memory);
    const ctx: ScenarioContext = {
      botId: speaker.bot.id,
      role: resolveBotRole(fact, speaker.bot.id),
      difficulty: speaker.bot.difficulty ?? null,
      tilt: emotion.tilt,
      grudgeOnActor: emotion.grudgeOnActor,
      actorIsHuman,
      targetIsHuman,
    };
    const picked = pickScenarioForSpeaker(
      scenarios,
      linesByScenario,
      fact,
      speaker,
      ctx,
      players,
      Math.min(3, Math.max(1, emotion.tilt)),
      random,
    );
    if (!picked) continue;

    const score = scoreCandidate({
      priority: picked.priority,
      voice: picked.voice,
      involvesHuman,
      isLastSpeaker: memory.lastSpeakerBotId === speaker.bot.id,
      random,
    });

    if (!best || score > best.score) {
      best = {
        speaker,
        emotion,
        priority: picked.priority,
        eligibleLines: picked.eligibleLines,
        score,
      };
    }
  }

  return best;
}

/** Selects a line preferring peak eligible intensity and avoiding recently spoken IDs. */
export function pickLineWithVariety(
  eligibleLines: readonly DialogueLine[],
  recentLineIds: readonly string[],
  random: Random,
): DialogueLine {
  const peakIntensity = Math.max(
    ...eligibleLines.map((line) => line.intensity),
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
  return pickRandom(pool, random);
}
