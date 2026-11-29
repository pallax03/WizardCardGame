import { describe, expect, it } from "vitest";

import { asPublicWizardEvent, parseServerEvent } from "../src/index.ts";

const FIXED_NOW = () => "2026-11-29T00:00:00.000Z";

describe("@wizard/protocol wire contracts", () => {
  it("normalizes Scala WizardEventsCodecs envelope (no top-level type/timestamp) and rejects malformed JSON", () => {
    const parsed = parseServerEvent(
      JSON.stringify({
        event: {
          type: "ActionEvent",
          action: "BidPlaced",
          playerId: 1,
          fields: { bid: 2 },
        },
      }),
      FIXED_NOW,
    );
    expect(parsed).toEqual({
      type: "event",
      event: {
        type: "ActionEvent",
        action: "BidPlaced",
        playerId: 1,
        fields: { bid: 2 },
      },
      timestamp: "2026-11-29T00:00:00.000Z",
    });

    expect(parseServerEvent("{broken", FIXED_NOW)).toBeNull();
  });

  it("normalizes BotMessage defaults (params and timestamp)", () => {
    const parsed = parseServerEvent(
      JSON.stringify({
        type: "bot_message",
        playerId: 3,
        lineId: "hello_1",
      }),
      FIXED_NOW,
    );
    expect(parsed).toEqual({
      type: "bot_message",
      playerId: 3,
      lineId: "hello_1",
      params: {},
      timestamp: "2026-11-29T00:00:00.000Z",
    });
  });

  it("acts as a Tolerant Reader when wizardEngine adds extra fields", () => {
    const cardPlayed = asPublicWizardEvent({
      type: "ActionEvent",
      action: "CardPlayed",
      playerId: 0,
      fields: {
        card: { type: "Standard", color: "Red", rank: 13 },
        winningCard: { type: "Wizard", id: 1 },
        followingColor: "Red",
        futureEngineField: "ignored-safely",
      },
    });
    expect(cardPlayed?.action).toBe("CardPlayed");
  });

  it("enforces Fog of War by returning null for DestinationScoped events", () => {
    const privateCards = asPublicWizardEvent({
      type: "ProgressEvent",
      action: "CardsDealt",
      destinationId: 0,
      fields: { round: 1 },
    });
    expect(privateCards).toBeNull();
  });
});
