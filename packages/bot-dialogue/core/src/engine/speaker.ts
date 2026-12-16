import type { BotTone, LobbyPlayer } from "@wizard/protocol";

import { getFactTargetId, type ObjectiveFact } from "../facts/index.ts";
import type { ActiveTone, DialogueLine } from "../scenarios/types.ts";
import type { LobbyContext } from "./ports.ts";

export type Speaker = {
  bot: LobbyPlayer;
  tone: ActiveTone;
};

const isBotPlayer = (p: LobbyPlayer): boolean => Boolean(p.difficulty);
const isOnlineHuman = (p: LobbyPlayer): boolean =>
  !p.difficulty && p.isOnline === true;

/**
 * Returns all active non-`Silent` bots in priority order (actor, target, others),
 * or `[]` when no humans are online.
 */
export function selectActiveSpeakers(
  fact: ObjectiveFact,
  lobby: LobbyContext,
): Speaker[] {
  if (!lobby.players.some(isOnlineHuman)) return [];

  const byId = new Map(lobby.players.map((p) => [p.id, p]));
  const ordered: LobbyPlayer[] = [];
  const seen = new Set<number>();

  const pushIfBot = (p: LobbyPlayer | undefined): void => {
    if (!p || !isBotPlayer(p) || seen.has(p.id)) return;
    seen.add(p.id);
    ordered.push(p);
  };

  if (fact.actorId !== undefined) pushIfBot(byId.get(fact.actorId));
  const targetId = getFactTargetId(fact);
  if (targetId !== undefined) pushIfBot(byId.get(targetId));
  for (const player of lobby.players) pushIfBot(player);

  const speakers: Speaker[] = [];
  for (const bot of ordered) {
    const tone = resolveActiveTone(bot);
    if (tone) speakers.push({ bot, tone });
  }
  return speakers;
}

/**
 * Resolves the DM recipient for `dm` lines, enforcing the no-self-DM invariant
 * and falling back to public (`undefined`) when the target human is offline.
 */
export function resolveDmTarget(
  line: DialogueLine,
  fact: ObjectiveFact,
  botId: number,
  players: readonly LobbyPlayer[],
): number | undefined {
  if (line.delivery !== "dm") return undefined;

  const targetId = getFactTargetId(fact) ?? fact.actorId;
  if (
    targetId !== undefined &&
    targetId !== botId &&
    players.some((p) => p.id === targetId && isOnlineHuman(p))
  ) {
    return targetId;
  }
  return undefined;
}

/** AFK-replacement bots default to `Toxic`; regular bots default to `Friendly`. */
function resolveActiveTone(bot: LobbyPlayer): ActiveTone | null {
  const tone: BotTone =
    bot.botTone ?? (bot.isAfkReplacement ? "Toxic" : "Friendly");
  return tone === "Silent" ? null : tone;
}
