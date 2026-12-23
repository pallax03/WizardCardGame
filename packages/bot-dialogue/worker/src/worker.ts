import type {
  DialogueDecision,
  DialogueDirector,
  ObjectiveFact,
} from "@wizard/bot-dialogue";
import { asPublicWizardEvent, parseServerEvent } from "@wizard/protocol";

import {
  isHandledEvent,
  isStrikeSystemAction,
  reduceWizardEvent,
  translateSystemEvent,
} from "./acl/reduce.ts";
import type { LobbyDirectory } from "./adapters/httpLobbyDirectory.ts";
import type { DialogueStore } from "./adapters/redisDialogueStore.ts";
import { extractPublicLobbyId, outboundChannelFor } from "./channels.ts";
import {
  computeReactionDelayMs,
  createDeliveryScheduler,
  type ScheduleFn,
} from "./deliveryScheduler.ts";
import { createKeyedQueue } from "./queue.ts";

export { computeReactionDelayMs, type ScheduleFn };

const CACHE_INVALIDATING_ACTIONS = new Set([
  "joined",
  "left",
  "online",
  "offline",
  "afk_replaced",
  "config_updated",
]);

const TRAILING_SCORE_GAP = 20;

export type DialogueWorkerDeps = {
  director: DialogueDirector;
  store: DialogueStore;
  lobbyDirectory: LobbyDirectory;
  publish: (channel: string, payload: string) => Promise<void>;
  /** Enables human-like reaction delay + staleness check (on in prod/dev, off in sync unit tests). */
  humanDelay?: boolean;
  /** Minimum ms between delayed depth-0 publications (preventing same-batch collisions). */
  antiCollisionMs?: number;
  schedule?: ScheduleFn;
  clock?: () => number;
  random?: () => number;
  logger?: Pick<Console, "error">;
};

function buildBotSpokeFollowUp(
  decision: DialogueDecision,
  scoresByPlayer: Readonly<Record<string, number>>,
): ObjectiveFact {
  const actorScore = scoresByPlayer[String(decision.message.playerId)];
  const allScores = Object.values(scoresByPlayer);
  const actorIsTrailing =
    actorScore !== undefined &&
    allScores.length >= 2 &&
    actorScore === Math.min(...allScores) &&
    Math.max(...allScores) - actorScore >= TRAILING_SCORE_GAP;

  return {
    type: "BOT_SPOKE",
    actorId: decision.message.playerId,
    tone: decision.message.tone === "Toxic" ? "Toxic" : "Friendly",
    tilt: decision.tilt,
    scenarioId: decision.scenarioId,
    lane: decision.lane,
    ...(actorScore !== undefined ? { actorScore } : {}),
    ...(actorIsTrailing ? { actorIsTrailing: true } : {}),
  };
}

/**
 * Application orchestrator bridging public Redis Pub/Sub events, stateless ACL reduction,
 * `DialogueDirector`, `DeliveryScheduler`, score-aware 1-hop replies, and outbound publishing.
 */
export function createDialogueWorker(deps: DialogueWorkerDeps): {
  handleMessage(channel: string, rawPayload: string): Promise<void>;
} {
  const logger = deps.logger ?? console;
  const queue = createKeyedQueue();
  const humanDelay = deps.humanDelay ?? false;
  const scheduler = createDeliveryScheduler({
    queue,
    antiCollisionMs: deps.antiCollisionMs,
    schedule: deps.schedule,
    clock: deps.clock,
    random: deps.random,
    logger,
  });

  const publishAndChain = async (
    lobbyId: string,
    fact: ObjectiveFact,
    decision: DialogueDecision,
    depth: 0 | 1,
  ): Promise<void> => {
    await decision.commit();
    scheduler.markPublished(lobbyId);
    await deps.publish(
      outboundChannelFor(lobbyId, decision.message),
      JSON.stringify(decision.message),
    );

    if (
      depth === 0 &&
      decision.message.destinationId === undefined &&
      fact.type !== "GAME_ENDED" &&
      fact.type !== "BOT_SPOKE"
    ) {
      const match = await deps.store.getMatch(lobbyId);
      const followUp = buildBotSpokeFollowUp(decision, match.scoresByPlayer);
      await reactAndPublish(lobbyId, followUp, undefined, 1);
    }
  };

  const reactAndPublish = async (
    lobbyId: string,
    fact: ObjectiveFact,
    resolvedLobby?: Awaited<ReturnType<LobbyDirectory["getLobby"]>>,
    depth: 0 | 1 = 0,
  ): Promise<void> => {
    const lobby =
      resolvedLobby ?? (await deps.lobbyDirectory.getLobby(lobbyId));
    if (!lobby) return;

    const decision = await deps.director.reactWithDecision(fact, lobby);
    if (!decision) return;

    if (!humanDelay) {
      await publishAndChain(lobbyId, fact, decision, depth);
      return;
    }

    scheduler.scheduleDelivery(lobbyId, fact.type, decision.lane, depth, () =>
      publishAndChain(lobbyId, fact, decision, depth),
    );
  };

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
        const isStrike = isStrikeSystemAction(parsed.action);
        if (CACHE_INVALIDATING_ACTIONS.has(parsed.action) || isStrike) {
          deps.lobbyDirectory.invalidate(lobbyId);
        }
        if (parsed.action === "afk_replaced" || isStrike) {
          const lobby = await deps.lobbyDirectory.getLobby(lobbyId);
          if (!lobby) return;
          const fact = translateSystemEvent(parsed, lobby);
          if (fact) {
            await reactAndPublish(lobbyId, fact, lobby);
          }
        }
        return;
      }

      const event = asPublicWizardEvent(parsed.event);
      if (!event || !isHandledEvent(event.action)) return;

      if (
        event.action === "GameStarted" ||
        event.action === "GameCancelled" ||
        event.action === "GameEnded"
      ) {
        scheduler.bumpGameEpoch(lobbyId);
      } else if (
        event.action === "BidPlaced" ||
        event.action === "CardPlayed"
      ) {
        scheduler.bumpActionEpoch(lobbyId);
      }

      const current = await deps.store.getMatch(lobbyId);
      const { nextState, action } = reduceWizardEvent(current, event);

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
          await reactAndPublish(lobbyId, action.fact);
          if (nextState === null) {
            deps.lobbyDirectory.invalidate(lobbyId);
          }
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
