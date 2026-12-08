import type { BotMessage } from "@wizard/protocol";

/**
 * Extracts `lobbyId` only from public lobby channels (`channel:<lobbyId>`).
 * Private unicast channels (`channel:<lobbyId>:<playerId>`) return `null` to enforce Fog of War.
 */
export function extractPublicLobbyId(channel: string): string | null {
  const parts = channel.split(":");
  if (parts.length !== 2 || parts[0] !== "channel" || parts[1].length === 0) {
    return null;
  }
  return parts[1];
}

export function outboundChannelFor(
  lobbyId: string,
  message: BotMessage,
): string {
  return message.destinationId !== undefined
    ? `channel:${lobbyId}:${message.destinationId}`
    : `channel:${lobbyId}`;
}
