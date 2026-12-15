import type { BotMessage } from "@wizard/protocol";

import { extractFactParams, type ObjectiveFact } from "./facts/index.ts";
import type {
  Clock,
  DialogueCatalogPort,
  LobbyContext,
  LobbyMemoryPort,
  Random,
} from "./ports.ts";
import { type DialogueLine, type DialogueRule, matchesRule } from "./rules.ts";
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

/**
 * Pure domain orchestrator turning an `ObjectiveFact` into at most one locale-agnostic `BotMessage`.
 */
export function createDialogueDirector(
  deps: DialogueDirectorDeps,
): DialogueDirector {
  const cooldownMs = deps.cooldownMs ?? 0;
  const clock = deps.clock ?? (() => Date.now());
  const random = deps.random ?? (() => Math.random());

  return {
    async react(fact, lobby) {
      const speakers = selectActiveSpeakers(fact, lobby);
      if (speakers.length === 0) return null;

      const nowMs = clock();
      const memory = await deps.memory.get(lobby.lobbyId);
      if (
        memory.lastSpokenAt !== undefined &&
        nowMs - memory.lastSpokenAt < cooldownMs
      ) {
        return null;
      }

      const rules = await deps.catalog.getRules();
      for (const speaker of speakers) {
        const line = pickMatchingLine(
          rules,
          fact,
          speaker,
          memory.recentLineIds,
          random,
        );
        if (!line) continue;

        const destinationId = resolveDmTarget(
          line,
          fact,
          speaker.bot.id,
          lobby.players,
        );

        await deps.memory.save(lobby.lobbyId, {
          lastSpokenAt: nowMs,
          recentLineIds: [...memory.recentLineIds, line.lineId].slice(
            -MAX_RECENT_LINE_IDS,
          ),
        });

        return {
          type: BOT_MESSAGE_TYPE,
          playerId: speaker.bot.id,
          ...(destinationId !== undefined ? { destinationId } : {}),
          lineId: line.lineId,
          params: extractFactParams(fact, speaker.bot, lobby.players),
          tone: speaker.tone,
          timestamp: new Date(nowMs).toISOString(),
        };
      }

      return null;
    },
  };
}

function pickMatchingLine(
  rules: readonly DialogueRule[],
  fact: ObjectiveFact,
  speaker: Speaker,
  recentLineIds: readonly string[],
  random: Random,
): DialogueLine | null {
  const candidates: Array<{
    specificity: number;
    toneLines: readonly DialogueLine[];
  }> = [];

  for (const rule of rules) {
    if (!matchesRule(rule, fact, speaker.bot.id)) continue;
    const toneLines = rule.lines.filter((line) => line.tone === speaker.tone);
    if (toneLines.length > 0) {
      candidates.push({
        specificity: Object.keys(rule.where).length,
        toneLines,
      });
    }
  }

  if (candidates.length === 0) return null;

  const maxSpecificity = candidates.reduce(
    (max, item) => Math.max(max, item.specificity),
    0,
  );
  const best = candidates.filter((item) => item.specificity === maxSpecificity);
  const pickedRule =
    best[Math.min(Math.floor(random() * best.length), best.length - 1)];
  return pickUnusedLine(pickedRule.toneLines, recentLineIds, random);
}

function pickUnusedLine(
  lines: readonly DialogueLine[],
  recentLineIds: readonly string[],
  random: Random,
): DialogueLine {
  const recentSet = new Set(recentLineIds);
  const fresh = lines.filter((line) => !recentSet.has(line.lineId));
  const pool = fresh.length > 0 ? fresh : lines;
  const idx = Math.floor(random() * pool.length);
  return pool[Math.min(idx, pool.length - 1)];
}
