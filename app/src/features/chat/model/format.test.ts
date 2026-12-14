import { describe, expect, it } from "vitest";
import type { BotMessage, ChatMessage } from "@wizard/protocol";
import {
  canGroupWithPrevious,
  classifySwipeDismiss,
  renderMessageText,
} from "./format";

describe("chat format helpers", () => {
  it("renders human messages as-is and interpolates BotMessage templates", () => {
    const human: ChatMessage = {
      type: "message",
      playerId: 1,
      text: "Ciao!",
      timestamp: "2026-12-14T10:00:00.000Z",
    };
    const bot: BotMessage = {
      type: "bot_message",
      playerId: 2,
      lineId: "bid_line",
      params: { actor: "Marco", bid: 3 },
      timestamp: "2026-12-14T10:00:05.000Z",
    };

    expect(renderMessageText(human, {})).toBe("Ciao!");
    expect(renderMessageText(bot, { bid_line: "{actor} punta {bid}" })).toBe(
      "Marco punta 3",
    );
    expect(renderMessageText(bot, {})).toBe("bid_line");
  });

  it("groups consecutive same-sender messages within 2 minutes", () => {
    const a: ChatMessage = {
      type: "message",
      playerId: 1,
      text: "Uno",
      timestamp: "2026-12-14T10:00:00.000Z",
    };
    const b: ChatMessage = {
      type: "message",
      playerId: 1,
      text: "Due",
      timestamp: "2026-12-14T10:01:30.000Z",
    };
    const c: ChatMessage = {
      type: "message",
      playerId: 1,
      text: "Tardi",
      timestamp: "2026-12-14T10:04:00.000Z",
    };

    expect(canGroupWithPrevious(a, b)).toBe(true);
    expect(canGroupWithPrevious(b, c)).toBe(false);
    expect(canGroupWithPrevious(a, { ...b, playerId: 2 })).toBe(false);
  });

  it("classifies downward swipe as 'all', horizontal as 'one', and small drags as null", () => {
    expect(classifySwipeDismiss({ x: 5, y: 65 }, { x: 0, y: 0 })).toBe("all");
    expect(classifySwipeDismiss({ x: -85, y: 10 }, { x: 0, y: 0 })).toBe("one");
    expect(classifySwipeDismiss({ x: 85, y: 10 }, { x: 0, y: 0 })).toBe("one");
    expect(classifySwipeDismiss({ x: 15, y: 15 }, { x: 20, y: 20 })).toBeNull();
  });
});
