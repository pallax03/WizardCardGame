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
  resolveScenarioLane,
  type ScenarioContext,
  type ScenarioLane,
  type SpeakerVoice,
} from "../scenarios/index.ts";
import { getBotEmotion } from "./emotion.ts";
import { isConceptOnCooldown, isLaneEligible } from "./gate.ts";
import type { LobbyMemoryState, Random } from "./ports.ts";
import { resolveDmTarget, type Speaker } from "./speaker.ts";

export type SpeakerCandidate = {
  speaker: Speaker;
  emotion: BotEmotionSnapshot;
  scenarioId: string;
  lane: ScenarioLane;
  eligibleLines: readonly DialogueLine[];
  score: number;
};

export type ScoreCandidateInput = {
  voice: SpeakerVoice;
  isLastSpeaker: boolean;
  random: Random;
};

/**
 * Computes a pure within-lane tie-break score combining 1st-person involvement,
 * speaker rotation, and jitter (strict `CLIMAX > BANTER` is enforced separately).
 */
export function scoreCandidate(input: ScoreCandidateInput): number {
  const roleBonus =
    input.voice === "TARGET" ? 14 : input.voice === "ACTOR" ? 9 : 0;
  const repeatPenalty = input.isLastSpeaker ? 20 : 0;
  const jitter = (input.random() - 0.5) * 2;
  return roleBonus - repeatPenalty + jitter;
}

/** Indexes active lines by their `scenarioId` (1:N). */
export function indexLinesByScenario(
  lines: readonly DialogueLine[],
): ReadonlyMap<string, readonly DialogueLine[]> {
  const byScenario = new Map<string, DialogueLine[]>();
  for (const line of lines) {
    const bucket = byScenario.get(line.scenarioId);
    if (bucket) bucket.push(line);
    else byScenario.set(line.scenarioId, [line]);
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

export type EscalationAxis = "tilt" | "grudge" | "strikes";

/** Returns the emotional escalation axis governing intensity `1..3` for a scenario. */
export function resolveEscalationAxis(
  scenarioId: string,
  factType?: ObjectiveFact["type"],
): EscalationAxis {
  if (scenarioId === "bot-robbed") return "grudge";
  if (scenarioId === "strike-warning" || factType === "STRIKE_RECEIVED") {
    return "strikes";
  }
  return "tilt";
}

/**
 * Resolves the intensity cap (1..3) per scenario axis:
 * - `"bot-robbed"` -> `emotion.grudgeOnActor`
 * - `STRIKE_RECEIVED` -> `fact.strikes`
 * - All others -> `emotion.tilt`
 */
export function resolveMaxIntensity(
  scenarioId: string,
  fact: ObjectiveFact,
  emotion: BotEmotionSnapshot,
): number {
  const axis = resolveEscalationAxis(scenarioId, fact.type);
  if (axis === "grudge") {
    return Math.min(3, Math.max(1, emotion.grudgeOnActor));
  }
  if (axis === "strikes" && fact.type === "STRIKE_RECEIVED") {
    return Math.min(3, Math.max(1, fact.strikes));
  }
  return Math.min(3, Math.max(1, emotion.tilt));
}

type PickedScenario = {
  scenarioId: string;
  lane: ScenarioLane;
  voice: SpeakerVoice;
  eligibleLines: readonly DialogueLine[];
};

/**
 * Evaluates scenarios in declaration order (most-specific -> most-general) for one speaker.
 * Enforces `firstClimax ?? firstBanter` so a `BANTER` can never shadow a `CLIMAX`, while
 * within-lane specificity is resolved deterministically without negative cross-scenario guards.
 */
function pickScenarioForSpeaker(
  scenarios: readonly AnyScenarioDef[],
  linesByScenario: ReadonlyMap<string, readonly DialogueLine[]>,
  memory: LobbyMemoryState,
  nowMs: number,
  conceptCooldownMs: number,
  fact: ObjectiveFact,
  speaker: Speaker,
  ctx: ScenarioContext,
  players: readonly LobbyPlayer[],
  emotion: BotEmotionSnapshot,
): PickedScenario | null {
  let firstBanter: PickedScenario | null = null;

  for (const scenario of scenarios) {
    if (scenario.factType !== fact.type) continue;
    const lane = resolveScenarioLane(scenario, fact);
    if (lane === "BANTER" && firstBanter !== null) continue;
    if (!isLaneEligible(lane, fact, memory)) continue;
    if (
      isConceptOnCooldown(
        scenario.id,
        fact.type,
        memory.conceptLastSpokenAt,
        nowMs,
        conceptCooldownMs,
      )
    ) {
      continue;
    }
    if (!matchesScenario(scenario, fact, ctx)) continue;

    const ownLines = linesByScenario.get(scenario.id) ?? [];
    const poolLines = scenario.sharedPool
      ? (linesByScenario.get(scenario.sharedPool) ?? [])
      : [];
    const scenarioLines =
      poolLines.length > 0 ? [...ownLines, ...poolLines] : ownLines;
    if (scenarioLines.length === 0) continue;

    const maxIntensity = resolveMaxIntensity(scenario.id, fact, emotion);
    const eligibleLines = scenarioLines.filter(
      (line) =>
        line.tone === speaker.tone &&
        line.intensity <= maxIntensity &&
        (line.delivery === "public" ||
          resolveDmTarget(line, fact, speaker.bot.id, players) !== undefined),
    );
    if (eligibleLines.length === 0) continue;

    const picked: PickedScenario = {
      scenarioId: scenario.id,
      lane,
      voice: scenario.voice,
      eligibleLines,
    };
    if (lane === "CLIMAX") return picked;
    firstBanter = picked;
  }

  return firstBanter;
}

/** Picks the highest-precedence `(bot, scenario)` candidate for `fact` (`CLIMAX` > `BANTER`, then score). */
export function pickWinningCandidate(
  speakers: readonly Speaker[],
  scenarios: readonly AnyScenarioDef[],
  linesByScenario: ReadonlyMap<string, readonly DialogueLine[]>,
  fact: ObjectiveFact,
  players: readonly LobbyPlayer[],
  memory: LobbyMemoryState,
  nowMs: number,
  conceptCooldownMs: number,
  random: Random,
): SpeakerCandidate | null {
  let best: SpeakerCandidate | null = null;
  const actorIsHuman = isHumanPlayerId(fact.actorId, players);
  const targetIsHuman = isHumanPlayerId(getFactTargetId(fact), players);

  for (const speaker of speakers) {
    const emotion = getBotEmotion(speaker.bot.id, fact.actorId, memory);
    const ctx: ScenarioContext = {
      role: resolveBotRole(fact, speaker.bot.id),
      actorIsHuman,
      targetIsHuman,
    };

    const picked = pickScenarioForSpeaker(
      scenarios,
      linesByScenario,
      memory,
      nowMs,
      conceptCooldownMs,
      fact,
      speaker,
      ctx,
      players,
      emotion,
    );
    if (!picked) continue;

    const score = scoreCandidate({
      voice: picked.voice,
      isLastSpeaker: memory.lastSpeakerBotId === speaker.bot.id,
      random,
    });

    const beatsBest =
      !best ||
      (picked.lane === "CLIMAX" && best.lane === "BANTER") ||
      (picked.lane === best.lane && score > best.score);
    if (beatsBest) {
      best = {
        speaker,
        emotion,
        scenarioId: picked.scenarioId,
        lane: picked.lane,
        eligibleLines: picked.eligibleLines,
        score,
      };
    }
  }

  return best;
}

/**
 * Selects a line enforcing Valve specificity > genericity (fresh primary scenario lines beat
 * `sharedPool` lines at the same intensity) while preferring peak intensity and avoiding `recentLineIds`.
 */
export function pickLineWithVariety(
  eligibleLines: readonly DialogueLine[],
  recentLineIds: readonly string[],
  random: Random,
  primaryScenarioId?: string,
): DialogueLine {
  const peakIntensity = Math.max(
    ...eligibleLines.map((line) => line.intensity),
  );
  const peakLines = eligibleLines.filter(
    (line) => line.intensity === peakIntensity,
  );
  const recentSet = new Set(recentLineIds);
  const isFresh = (line: DialogueLine) => !recentSet.has(line.lineId);
  const isPrimary = (line: DialogueLine) =>
    primaryScenarioId === undefined || line.scenarioId === primaryScenarioId;

  const freshPrimaryPeak = peakLines.filter(
    (line) => isPrimary(line) && isFresh(line),
  );
  if (freshPrimaryPeak.length > 0) return pickRandom(freshPrimaryPeak, random);
  const freshPeak = peakLines.filter(isFresh);
  if (freshPeak.length > 0) return pickRandom(freshPeak, random);
  const freshPrimary = eligibleLines.filter(
    (line) => isPrimary(line) && isFresh(line),
  );
  if (freshPrimary.length > 0) return pickRandom(freshPrimary, random);
  const freshAny = eligibleLines.filter(isFresh);
  if (freshAny.length > 0) return pickRandom(freshAny, random);
  const primaryPeak = peakLines.filter(isPrimary);
  return pickRandom(primaryPeak.length > 0 ? primaryPeak : peakLines, random);
}
