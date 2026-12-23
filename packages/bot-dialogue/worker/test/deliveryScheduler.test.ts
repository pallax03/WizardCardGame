import { describe, expect, it } from "vitest";

import {
  computeReactionDelayMs,
  createDeliveryScheduler,
} from "../src/deliveryScheduler.ts";
import { createKeyedQueue } from "../src/queue.ts";
import { flush } from "./helpers.ts";

describe("DeliveryScheduler", () => {
  it("computes reaction delay buckets in the 300-2200ms human-like range", () => {
    expect(computeReactionDelayMs("GAME_ENDED", "CLIMAX", () => 0.99)).toBe(
      300,
    );
    expect(computeReactionDelayMs("BOT_SPOKE", "BANTER", () => 0)).toBe(1_400);
    expect(computeReactionDelayMs("BOT_SPOKE", "BANTER", () => 0.999)).toBe(
      2_199,
    );
    expect(computeReactionDelayMs("CARD_PLAYED", "BANTER", () => 0)).toBe(550);
    expect(computeReactionDelayMs("BID_PLACED", "BANTER", () => 0.999)).toBe(
      849,
    );
    expect(computeReactionDelayMs("TRICK_ENDED", "CLIMAX", () => 0)).toBe(550);
    expect(computeReactionDelayMs("ROUND_ENDED", "CLIMAX", () => 0)).toBe(
      1_000,
    );
    expect(computeReactionDelayMs("TRICK_ENDED", "BANTER", () => 0.999)).toBe(
      1_649,
    );
  });

  it("enforces 3 orthogonal staleness epochs: gameEpoch, actionEpoch (strikes only), publishEpoch (BOT_SPOKE only)", async () => {
    let now = 10_000;
    const delivered: string[] = [];
    const timers: Array<{ fn: () => void; delayMs: number }> = [];
    const scheduler = createDeliveryScheduler({
      queue: createKeyedQueue(),
      antiCollisionMs: 3_500,
      clock: () => now,
      random: () => 0,
      schedule: (fn, delayMs) => timers.push({ fn, delayMs }),
    });

    // 1. actionEpoch cancels STRIKE_RECEIVED, but NOT BID_PLACED.
    scheduler.scheduleDelivery(
      "b",
      "STRIKE_RECEIVED",
      "CLIMAX",
      0,
      async () => {
        delivered.push("strike");
      },
    );
    scheduler.scheduleDelivery("b", "BID_PLACED", "BANTER", 0, async () => {
      delivered.push("bid");
    });
    scheduler.bumpActionEpoch("b");
    timers.shift()!.fn();
    timers.shift()!.fn();
    await flush();
    expect(delivered).toEqual(["bid"]);

    // 2. publishEpoch cancels pending BOT_SPOKE, but NEVER cancels primary ROUND_ENDED CLIMAX.
    scheduler.scheduleDelivery("b", "ROUND_ENDED", "CLIMAX", 0, async () => {
      scheduler.markPublished("b");
      delivered.push("round_end");
    });
    scheduler.scheduleDelivery("b", "BOT_SPOKE", "BANTER", 1, async () => {
      delivered.push("bot_reply");
    });
    timers.shift()!.fn(); // round_end publishes & bumps publishEpoch
    await flush();
    timers.shift()!.fn(); // bot_reply sees stale publishEpoch -> cancelled!
    await flush();
    expect(delivered).toEqual(["bid", "round_end"]);

    // 3. antiCollisionMs blocks back-to-back depth-0 non-round barks, while ROUND_ENDED & GAME_ENDED bypass it.
    now += 500;
    scheduler.scheduleDelivery("b", "TRICK_ENDED", "BANTER", 0, async () => {
      delivered.push("blocked_trick");
    });
    scheduler.scheduleDelivery("b", "ROUND_ENDED", "CLIMAX", 0, async () => {
      delivered.push("allowed_round");
    });
    timers.shift()!.fn();
    timers.shift()!.fn();
    await flush();
    expect(delivered).toEqual(["bid", "round_end", "allowed_round"]);

    // 4. gameEpoch cancels pending TRICK_ENDED, but NEVER cancels GAME_ENDED.
    now += 10_000;
    scheduler.scheduleDelivery("b", "TRICK_ENDED", "CLIMAX", 0, async () => {
      delivered.push("cancelled_trick");
    });
    scheduler.scheduleDelivery("b", "GAME_ENDED", "CLIMAX", 0, async () => {
      delivered.push("game_end");
    });
    scheduler.bumpGameEpoch("b");
    timers.shift()!.fn();
    timers.shift()!.fn();
    await flush();
    expect(delivered).toEqual([
      "bid",
      "round_end",
      "allowed_round",
      "game_end",
    ]);
  });
});
