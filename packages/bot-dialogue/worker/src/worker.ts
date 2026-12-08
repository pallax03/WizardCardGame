import type { DialogueDirector } from "@wizard/bot-dialogue";
import { asPublicWizardEvent, parseServerEvent } from "@wizard/protocol";

import { isHandledEvent, translateWizardEvent } from "./acl/index.ts";
import type { LobbyDirectory } from "./adapters/httpLobbyDirectory.ts";
import type { DialogueStore } from "./adapters/redisDialogueStore.ts";
import { extractPublicLobbyId, outboundChannelFor } from "./channels.ts";
import { createKeyedQueue } from "./queue.ts";

const CACHE_INVALIDATING_ACTIONS = new Set([
  "joined",
  "left",
  "online",
  "offline",
  "afk_replaced",
  "bot_tone_changed",
]);

export type DialogueWorkerDeps = {
  director: DialogueDirector;
  store: DialogueStore;
  lobbyDirectory: LobbyDirectory;
  publish: (channel: string, payload: string) => Promise<void>;
  logger?: Pick<Console, "error">;
};

/**
 * Application orchestrator bridging public Redis Pub/Sub events, stateless ACL reduction,
 * `DialogueDirector`, and outbound `BotMessage` publishing.
 */
export function createDialogueWorker(deps: DialogueWorkerDeps): {
  handleMessage(channel: string, rawPayload: string): Promise<void>;
} {
  const logger = deps.logger ?? console;
  const queue = createKeyedQueue();

  const processLobbyMessage = async (
    lobbyId: string,
    channel: string,
    rawPayload: string,
  ): Promise<void> => {
    try {
      const parsed = parseServerEvent(rawPayload);
      if (
        !parsed ||
        parsed.type === "message" ||
        parsed.type === "bot_message"
      ) {
        return;
      }

      if (parsed.type === "system") {
        if (CACHE_INVALIDATING_ACTIONS.has(parsed.action)) {
          deps.lobbyDirectory.invalidate(lobbyId);
        }
        return;
      }

      const event = asPublicWizardEvent(parsed.event);
      if (!event || !isHandledEvent(event.action)) return;

      const current = await deps.store.getMatch(lobbyId);
      const { nextState, action } = translateWizardEvent(
        lobbyId,
        current,
        event,
      );

      if (nextState === null) {
        await deps.store.clearMatch(lobbyId);
      } else if (nextState !== current) {
        await deps.store.saveMatch(lobbyId, nextState);
      }

      switch (action.kind) {
        case "ignore":
          return;
        case "lobby_changed":
        case "match_ended":
          deps.lobbyDirectory.invalidate(lobbyId);
          return;
        case "match_started":
          deps.lobbyDirectory.invalidate(lobbyId);
          await deps.store.resetForNewMatch(lobbyId);
          return;
        case "fact": {
          const lobby = await deps.lobbyDirectory.getLobby(lobbyId);
          if (!lobby) return;

          const reply = await deps.director.react(action.fact, lobby);
          if (!reply) return;

          await deps.publish(
            outboundChannelFor(lobbyId, reply),
            JSON.stringify(reply),
          );
          return;
        }
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      logger.error(`[dialogue-worker] Error handling ${channel}: ${message}`);
    }
  };

  return {
    handleMessage(channel, rawPayload) {
      const lobbyId = extractPublicLobbyId(channel);
      if (!lobbyId) return Promise.resolve();
      return queue.enqueue(lobbyId, () =>
        processLobbyMessage(lobbyId, channel, rawPayload),
      );
    },
  };
}
