import type { ObjectiveFact, ScenarioLane } from "@wizard/bot-dialogue";

import type { KeyedQueue } from "./queue.ts";

const DEFAULT_ANTI_COLLISION_MS = 3_500;

export type ScheduleFn = (fn: () => void, delayMs: number) => void;

export type LobbyEpoch = {
  gameEpoch: number;
  actionEpoch: number;
  publishEpoch: number;
};

export type DeliveryScheduler = {
  bumpGameEpoch(lobbyId: string): void;
  bumpActionEpoch(lobbyId: string): void;
  markPublished(lobbyId: string): void;
  scheduleDelivery(
    lobbyId: string,
    factType: ObjectiveFact["type"],
    lane: ScenarioLane,
    depth: 0 | 1,
    deliver: () => Promise<void>,
  ): void;
};

/** Computes a human-like reaction + typing delay (`300-2200ms`) without fake typing UI state. */
export function computeReactionDelayMs(
  factType: ObjectiveFact["type"],
  lane: ScenarioLane,
  random: () => number,
): number {
  if (factType === "GAME_ENDED") return 300;
  if (factType === "BOT_SPOKE") return 1_400 + Math.floor(random() * 800);
  if (
    factType === "CARD_PLAYED" ||
    factType === "BID_PLACED" ||
    (lane === "CLIMAX" && factType !== "ROUND_ENDED")
  ) {
    return 550 + Math.floor(random() * 300);
  }
  return 1_000 + Math.floor(random() * 650);
}

/**
 * Pure per-lobby delivery scheduler owning human-like reaction delays, 3 orthogonal staleness
 * epochs (`gameEpoch`, `actionEpoch`, `publishEpoch`), and same-batch anti-collision gating.
 */
export function createDeliveryScheduler(opts: {
  queue: KeyedQueue;
  antiCollisionMs?: number;
  schedule?: ScheduleFn;
  clock?: () => number;
  random?: () => number;
  logger?: Pick<Console, "error">;
}): DeliveryScheduler {
  const antiCollisionMs = opts.antiCollisionMs ?? DEFAULT_ANTI_COLLISION_MS;
  const schedule: ScheduleFn =
    opts.schedule ?? ((fn, ms) => void setTimeout(fn, ms));
  const clock = opts.clock ?? (() => Date.now());
  const random = opts.random ?? (() => Math.random());
  const logger = opts.logger ?? console;
  const epochs = new Map<string, LobbyEpoch>();
  const lastPublishedAt = new Map<string, number>();

  const getEpoch = (lobbyId: string): LobbyEpoch => {
    let ep = epochs.get(lobbyId);
    if (!ep) {
      ep = { gameEpoch: 0, actionEpoch: 0, publishEpoch: 0 };
      epochs.set(lobbyId, ep);
    }
    return ep;
  };

  const isStale = (
    lobbyId: string,
    factType: ObjectiveFact["type"],
    snapshot: LobbyEpoch,
  ): boolean => {
    if (factType === "GAME_ENDED") return false;
    const current = getEpoch(lobbyId);
    // 1. gameEpoch: match ended/restarted (NEVER bumped on RoundStarted).
    if (current.gameEpoch !== snapshot.gameEpoch) return true;
    // 2. actionEpoch: slow player acted -> cancel ONLY pending strike warnings.
    if (
      factType === "STRIKE_RECEIVED" &&
      current.actionEpoch !== snapshot.actionEpoch
    ) {
      return true;
    }
    // 3. publishEpoch: another message published -> cancel ONLY pending BOT_SPOKE replies.
    if (
      factType === "BOT_SPOKE" &&
      current.publishEpoch !== snapshot.publishEpoch
    ) {
      return true;
    }
    return false;
  };

  return {
    bumpGameEpoch(lobbyId) {
      const ep = getEpoch(lobbyId);
      ep.gameEpoch += 1;
      ep.actionEpoch += 1;
      ep.publishEpoch += 1;
      lastPublishedAt.delete(lobbyId);
    },
    bumpActionEpoch(lobbyId) {
      getEpoch(lobbyId).actionEpoch += 1;
    },
    markPublished(lobbyId) {
      getEpoch(lobbyId).publishEpoch += 1;
      lastPublishedAt.set(lobbyId, clock());
    },
    scheduleDelivery(lobbyId, factType, lane, depth, deliver) {
      const snapshot: LobbyEpoch = { ...getEpoch(lobbyId) };
      const delayMs = computeReactionDelayMs(factType, lane, random);

      schedule(() => {
        void opts.queue
          .enqueue(lobbyId, async () => {
            if (isStale(lobbyId, factType, snapshot)) return;
            if (
              depth === 0 &&
              factType !== "GAME_ENDED" &&
              factType !== "ROUND_ENDED" &&
              antiCollisionMs > 0
            ) {
              const prevPub = lastPublishedAt.get(lobbyId);
              if (
                prevPub !== undefined &&
                clock() - prevPub < antiCollisionMs
              ) {
                return;
              }
            }
            await deliver();
          })
          .catch((err: unknown) => {
            const message = err instanceof Error ? err.message : String(err);
            logger.error(
              `[dialogue-worker] Delayed publish error for ${lobbyId}: ${message}`,
            );
          });
      }, delayMs);
    },
  };
}
