import {
  asPublicWizardEvent,
  type Card,
  parseServerEvent,
} from "@wizard/protocol";
import { describe, expect, it } from "vitest";

import { isHandledEvent, reduceWizardEvent } from "../src/acl/reduce.ts";
import { createMatchState, type MatchState } from "../src/acl/state.ts";
import { extractPublicLobbyId } from "../src/channels.ts";

const reduce = (state: MatchState, event: Record<string, unknown>) => {
  const parsed = parseServerEvent(JSON.stringify({ event }));
  if (!parsed || parsed.type !== "event") {
    return { nextState: state, action: { kind: "ignore" as const } };
  }
  const publicEvent = asPublicWizardEvent(parsed.event);
  return publicEvent
    ? reduceWizardEvent(state, publicEvent)
    : { nextState: state, action: { kind: "ignore" as const } };
};

const roundStarted = (round: number, trump: Record<string, unknown>) => ({
  type: "ProgressEvent",
  action: "RoundStarted",
  fields: { round, trump },
});

const bidPlaced = (playerId: number, bid: number) => ({
  type: "ActionEvent",
  action: "BidPlaced",
  playerId,
  fields: { bid },
});

const cardPlayed = (playerId: number, card: Card, winningCard: Card) => ({
  type: "ActionEvent",
  action: "CardPlayed",
  playerId,
  fields: { card, winningCard },
});

describe("WizardPubSubAcl (pure reducer)", () => {
  it("accepts only public lobby channels and rejects private unicast channels", () => {
    expect(extractPublicLobbyId("channel:banana")).toBe("banana");
    expect(extractPublicLobbyId("channel:banana:0")).toBeNull();
    expect(extractPublicLobbyId("channel:")).toBeNull();
    expect(extractPublicLobbyId("lobby:banana")).toBeNull();
    expect(isHandledEvent("BidPlaced")).toBe(true);
    expect(isHandledEvent("TurnOf")).toBe(false);
  });

  it("translates RoundStarted + BidPlaced into lean BID_PLACED facts", () => {
    let state = createMatchState();

    const start = reduce(state, {
      type: "LifecycleEvent",
      action: "GameStarted",
      fields: { playersIds: [0, 1, 2] },
    });
    expect(start.action).toEqual({ kind: "match_started" });
    state = start.nextState!;

    state = reduce(state, roundStarted(3, { type: "Absent" })).nextState!;

    const first = reduce(state, bidPlaced(0, 1));
    expect(first.action).toEqual({
      kind: "fact",
      fact: {
        type: "BID_PLACED",
        actorId: 0,
        bid: 1,
        round: 3,
      },
    });
    state = first.nextState!;
    expect(state.bidsByPlayer["0"]).toBe(1);
  });

  it("emits instant CARD_PLAYED facts for Wizards (including Round 1 clash) and tracks trickNumber + target bid/tricksWon", () => {
    let state = createMatchState();
    state = reduce(
      state,
      roundStarted(2, {
        type: "WizardUnresolved",
        card: { type: "Wizard", id: 1 },
      }),
    ).nextState!;
    state = reduce(state, {
      type: "ActionEvent",
      action: "TrumpColorResolved",
      playerId: 0,
      fields: { color: "Red" },
    }).nextState!;

    state = reduce(state, bidPlaced(0, 2)).nextState!;
    state = reduce(state, bidPlaced(1, 1)).nextState!;

    const redThirteen: Card = { type: "Standard", color: "Red", rank: 13 };
    const wiz1: Card = { type: "Wizard", id: 1 };
    const wiz2: Card = { type: "Wizard", id: 2 };

    // Normal card does not emit CARD_PLAYED.
    const normal = reduce(state, cardPlayed(0, redThirteen, redThirteen));
    expect(normal.action).toEqual({ kind: "ignore" });
    state = normal.nextState!;

    // Winning Wizard emits instant CARD_PLAYED with victim's bid & tricksWon.
    const firstWiz = reduce(state, cardPlayed(1, wiz1, wiz1));
    expect(firstWiz.action).toEqual({
      kind: "fact",
      fact: {
        type: "CARD_PLAYED",
        actorId: 1,
        round: 2,
        trickNumber: 1,
        card: wiz1,
        isWinningCard: true,
        wizardCount: 1,
        target: {
          playerId: 0,
          card: redThirteen,
          isTrump: true,
          bid: 2,
          tricksWon: 0,
        },
      },
    });
    state = firstWiz.nextState!;

    // Second Wizard in same trick emits clash CARD_PLAYED with wizardCount = 2.
    const secondWiz = reduce(state, cardPlayed(2, wiz2, wiz1));
    expect(secondWiz.action).toEqual({
      kind: "fact",
      fact: {
        type: "CARD_PLAYED",
        actorId: 1,
        round: 2,
        trickNumber: 1,
        card: wiz2,
        isWinningCard: false,
        wizardCount: 2,
        target: { playerId: 2, card: wiz2, isTrump: false },
      },
    });
    state = secondWiz.nextState!;

    const trick = reduce(state, {
      type: "ProgressEvent",
      action: "TrickWon",
      playerId: 1,
      fields: { tricksWon: 1, trickedCards: [redThirteen, wiz1, wiz2] },
    });
    expect(trick.action).toEqual({
      kind: "fact",
      fact: {
        type: "TRICK_ENDED",
        actorId: 1,
        round: 2,
        trickNumber: 1,
        winnerBid: 1,
        winnerTricksWon: 1,
        winningCard: wiz1,
        winningCardIsTrump: false,
        target: {
          playerId: 0,
          card: redThirteen,
          isTrump: true,
          bid: 2,
          tricksWon: 0,
        },
      },
    });
    expect(trick.nextState?.tricksCompletedInRound).toBe(1);
    expect(trick.nextState?.tricksWonByPlayer["1"]).toBe(1);
  });

  it("ignores TrickWon when winnerId does not match tracked currentWinner", () => {
    let state = createMatchState();
    const redTen: Card = { type: "Standard", color: "Red", rank: 10 };

    state = reduce(state, cardPlayed(0, redTen, redTen)).nextState!;
    const trick = reduce(state, {
      type: "ProgressEvent",
      action: "TrickWon",
      playerId: 1,
      fields: { tricksWon: 1, trickedCards: [redTen] },
    });
    expect(trick.action).toEqual({ kind: "ignore" });
    expect(trick.nextState?.trick.winner).toBeNull();
  });

  it("emits ROUND_ENDED on RoundScored and GAME_ENDED on GameEnded", () => {
    let state = createMatchState();
    state = reduce(state, roundStarted(4, { type: "Absent" })).nextState!;
    state = reduce(state, bidPlaced(0, 4)).nextState!;
    state = reduce(state, bidPlaced(1, 1)).nextState!;

    const scored = reduce(state, {
      type: "ProgressEvent",
      action: "RoundScored",
      fields: {
        playersIds: [0, 1],
        scoreboard: {
          "0": [{ round: 4, bid: 4, score: -10 }],
          "1": [{ round: 4, bid: 1, score: 30 }],
        },
      },
    });
    expect(scored.action).toEqual({
      kind: "fact",
      fact: {
        type: "ROUND_ENDED",
        round: 4,
        actorId: 1,
        targetId: 0,
        topGain: 30,
        worstLoss: -10,
        bustedCount: 1,
        hitCount: 1,
      },
    });
    expect(scored.nextState?.scoresByPlayer).toEqual({ "0": -10, "1": 30 });
    state = scored.nextState!;

    const ended = reduce(state, {
      type: "LifecycleEvent",
      action: "GameEnded",
      fields: {
        playersIds: [0, 1],
        finalScores: {
          "0": [
            { round: 1, bid: 1, score: 30 },
            { round: 2, bid: 2, score: 10 },
          ],
          "1": [
            { round: 1, bid: 0, score: -10 },
            { round: 2, bid: 2, score: 30 },
          ],
        },
      },
    });
    expect(ended.nextState).toBeNull();
    expect(ended.action).toEqual({
      kind: "fact",
      fact: {
        type: "GAME_ENDED",
        actorId: 1,
        targetId: 0,
        winnerScore: 30,
        margin: 20,
      },
    });
  });
});
