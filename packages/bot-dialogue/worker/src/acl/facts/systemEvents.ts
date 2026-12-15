import {
  afkReplacedFact,
  type LobbyContext,
  type ObjectiveFact,
  strikeReceivedFact,
} from "@wizard/bot-dialogue";
import type { SystemEvent } from "@wizard/protocol";

export function isStrikeSystemAction(action: string): boolean {
  return action === "strikes_updated" || /^strikes_\d+$/.test(action);
}

export function translateSystemEvent(
  lobbyId: string,
  event: SystemEvent,
  lobby: LobbyContext,
): ObjectiveFact | null {
  if (event.action === "afk_replaced") {
    return afkReplacedFact.create({ lobbyId, actorId: event.playerId });
  }

  if (isStrikeSystemAction(event.action)) {
    const strikes =
      lobby.players.find((p) => p.id === event.playerId)?.strikes ?? 0;
    if (strikes < 1) return null;
    return strikeReceivedFact.create({
      lobbyId,
      actorId: event.playerId,
      strikes,
      ...(lobby.maxStrikes !== undefined
        ? { maxStrikes: lobby.maxStrikes }
        : {}),
    });
  }

  return null;
}
