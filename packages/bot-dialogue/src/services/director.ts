import type { BotMessage } from "@wizard/protocol";

import type { ObjectiveFact } from "../model/facts.ts";
import { type DialogueLine, matchesRule } from "../model/rules.ts";
import type {
  Clock,
  DialogueCatalogPort,
  LobbyContext,
  LobbyMemoryPort,
  LobbyMemoryState,
  Random,
} from "../ports/ports.ts";
import { extractFactParams } from "./params.ts";
import { resolveDmTarget, selectSpeaker, type Speaker } from "./speaker.ts";

const MAX_RECENT_LINE_IDS = 30;
const BOT_MESSAGE_TYPE = "bot_message" as const;

/**
 * Pure domain orchestrator turning an `ObjectiveFact` into at most one locale-agnostic `BotMessage`.
 */
export class DialogueDirector {
  private readonly catalog: DialogueCatalogPort;
  private readonly memory: LobbyMemoryPort;
  private readonly cooldownMs: number;
  private readonly clock: Clock;
  private readonly random: Random;

  constructor(deps: {
    catalog: DialogueCatalogPort;
    memory: LobbyMemoryPort;
    cooldownMs?: number;
    clock?: Clock;
    random?: Random;
  }) {
    this.catalog = deps.catalog;
    this.memory = deps.memory;
    this.cooldownMs = deps.cooldownMs ?? 0;
    this.clock = deps.clock ?? (() => Date.now());
    this.random = deps.random ?? (() => Math.random());
  }

  async react(
    fact: ObjectiveFact,
    lobby: LobbyContext,
  ): Promise<BotMessage | null> {
    const speaker = selectSpeaker(fact, lobby);
    if (!speaker) return null;

    const nowMs = this.clock();
    const memory = await this.memory.get(lobby.lobbyId);
    if (this.isCoolingDown(memory, nowMs)) return null;

    const line = await this.pickMatchingLine(
      fact,
      speaker,
      memory.recentLineIds,
    );
    if (!line) return null;

    return this.emitMessage(fact, lobby, speaker, line, memory, nowMs);
  }

  private isCoolingDown(memory: LobbyMemoryState, nowMs: number): boolean {
    if (memory.lastSpokenAt === undefined) return false;
    return nowMs - memory.lastSpokenAt < this.cooldownMs;
  }

  private async pickMatchingLine(
    fact: ObjectiveFact,
    speaker: Speaker,
    recentLineIds: readonly string[],
  ): Promise<DialogueLine | null> {
    const rules = await this.catalog.getRules();
    for (const rule of rules) {
      if (!matchesRule(rule, fact, speaker.bot.playerId)) continue;
      const toneLines = rule.lines.filter((line) => line.tone === speaker.tone);
      if (toneLines.length > 0) {
        return pickUnusedLine(toneLines, recentLineIds, this.random);
      }
    }
    return null;
  }

  private async emitMessage(
    fact: ObjectiveFact,
    lobby: LobbyContext,
    speaker: Speaker,
    line: DialogueLine,
    memory: LobbyMemoryState,
    nowMs: number,
  ): Promise<BotMessage> {
    const destinationId = resolveDmTarget(
      line,
      fact,
      speaker.bot.playerId,
      lobby.onlineHumanIds,
    );

    await this.memory.save(lobby.lobbyId, {
      lastSpokenAt: nowMs,
      recentLineIds: [...memory.recentLineIds, line.lineId].slice(
        -MAX_RECENT_LINE_IDS,
      ),
    });

    return {
      type: BOT_MESSAGE_TYPE,
      playerId: speaker.bot.playerId,
      ...(destinationId !== undefined ? { destinationId } : {}),
      lineId: line.lineId,
      params: extractFactParams(fact, speaker.bot, lobby.players),
      tone: speaker.tone,
      timestamp: new Date(nowMs).toISOString(),
    };
  }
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
