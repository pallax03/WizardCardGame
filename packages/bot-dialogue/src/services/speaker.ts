import type { BotTone } from "@wizard/protocol";

import type { FactParticipant, ObjectiveFact } from "../model/facts.ts";
import type { ActiveTone, DialogueLine } from "../model/rules.ts";
import type { LobbyContext } from "../ports/ports.ts";

export type Speaker = {
  bot: FactParticipant;
  tone: ActiveTone;
};

/**
 * Picks the bot that should react to `fact` and resolves its active tone.
 * Returns `null` when no humans are online or when the selected bot is `Silent`.
 */
export function selectSpeaker(
  fact: ObjectiveFact,
  lobby: LobbyContext,
): Speaker | null {
  if (lobby.onlineHumanIds.length === 0) return null;

  const bot = findCandidateBot(fact, lobby.players);
  if (!bot) return null;

  const tone = resolveActiveTone(bot);
  return tone ? { bot, tone } : null;
}

/**
 * Resolves the DM recipient for `dm` lines, enforcing the no-self-DM invariant
 * and falling back to public (`undefined`) when the target human is offline.
 */
export function resolveDmTarget(
  line: DialogueLine,
  fact: ObjectiveFact,
  botId: number,
  onlineHumanIds: readonly number[],
): number | undefined {
  if (line.delivery !== "dm") return undefined;

  const targetId =
    fact.type === "TRICK_ENDED" && fact.target !== undefined
      ? fact.target.playerId
      : fact.actorId;

  if (targetId !== botId && onlineHumanIds.includes(targetId)) {
    return targetId;
  }

  return undefined;
}

function findCandidateBot(
  fact: ObjectiveFact,
  players: readonly FactParticipant[],
): FactParticipant | undefined {
  const byId = new Map(players.map((p) => [p.playerId, p]));
  const actor = byId.get(fact.actorId);
  if (actor?.isBot) return actor;

  if (fact.type === "TRICK_ENDED" && fact.target !== undefined) {
    const target = byId.get(fact.target.playerId);
    if (target?.isBot) return target;
  }

  return players.find((p) => p.isBot && p.botTone !== "Silent");
}

/** AFK-replacement bots default to `Toxic`; regular bots default to `Friendly`. */
function resolveActiveTone(bot: FactParticipant): ActiveTone | null {
  const tone: BotTone =
    bot.botTone ?? (bot.isAfkReplacement ? "Toxic" : "Friendly");
  return tone === "Silent" ? null : tone;
}
