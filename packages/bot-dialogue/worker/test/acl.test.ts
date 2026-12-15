import {
  asPublicWizardEvent,
  type Card,
  parseServerEvent,
} from "@wizard/protocol";
import { describe, expect, it } from "vitest";

import {
  createMatchState,
  isHandledEvent,
  type MatchState,
  translateWizardEvent,
} from "../src/acl/index.ts";
import { extractPublicLobbyId } from "../src/channels.ts";

const reduce = (
  state: MatchState,
  lobbyId: string,
  event: Record<string, unknown>,
) => {
  const parsed = parseServerEvent(JSON.stringify({ event }));
  if (!parsed || parsed.type !== "event") {
    return { nextState: state, action: { kind: "ignore" as const } };
  }
  const publicEvent = asPublicWizardEvent(parsed.event);
  return publicEvent
    ? translateWizardEvent(lobbyId, state, publicEvent)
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

  it("translates RoundStarted + BidPlaced into BID_PLACED facts with relative metrics", () => {
    let state = createMatchState();

    const start = reduce(state, "banana", {
      type: "LifecycleEvent",
      action: "GameStarted",
      fields: { playersIds: [0, 1, 2] },
    });
    expect(start.action).toEqual({ kind: "match_started", lobbyId: "banana" });
    state = start.nextState!;

    const rStart = reduce(state, "banana", roundStarted(3, { type: "Absent" }));
    expect(rStart.action).toEqual({ kind: "ignore" });
    state = rStart.nextState!;

    const first = reduce(state, "banana", bidPlaced(0, 1));
    expect(first.action).toEqual({
      kind: "fact",
      fact: {
        type: "BID_PLACED",
        lobbyId: "banana",
        actorId: 0,
        bid: 1,
        round: 3,
        totalBidsSoFar: 1,
        isLastBidder: false,
        bidRatio: 1 / 3,
        isHighestBidSoFar: false,
        isZeroBid: false,
        overbidDelta: -2,
      },
    });
    state = first.nextState!;

    const second = reduce(state, "banana", bidPlaced(1, 2));
    expect(second.action).toMatchObject({
      kind: "fact",
      fact: { isHighestBidSoFar: true, totalBidsSoFar: 3, isZeroBid: false },
    });
    state = second.nextState!;

    const last = reduce(state, "banana", bidPlaced(2, 0));
    expect(last.action).toEqual({
      kind: "fact",
      fact: {
        type: "BID_PLACED",
        lobbyId: "banana",
        actorId: 2,
        bid: 0,
        round: 3,
        totalBidsSoFar: 3,
        isLastBidder: true,
        bidRatio: 0,
        isHighestBidSoFar: false,
        isZeroBid: true,
        overbidDelta: 0,
      },
    });
  });

  it("tracks trump and overtakes across CardPlayed -> TrickWon", () => {
    let state = createMatchState();
    state = reduce(
      state,
      "banana",
      roundStarted(2, {
        type: "WizardUnresolved",
        card: { type: "Wizard", id: 1 },
      }),
    ).nextState!;
    const resolved = reduce(state, "banana", {
      type: "ActionEvent",
      action: "TrumpColorResolved",
      playerId: 0,
      fields: { color: "Red" },
    });
    expect(resolved.action).toEqual({
      kind: "fact",
      fact: {
        type: "TRUMP_REVEALED",
        lobbyId: "banana",
        round: 2,
        kind: "WIZARD_CHOSEN",
        actorId: 0,
        color: "Red",
      },
    });
    state = resolved.nextState!;

    state = reduce(state, "banana", bidPlaced(1, 1)).nextState!;

    const redThirteen: Card = { type: "Standard", color: "Red", rank: 13 };
    const wizard: Card = { type: "Wizard", id: 2 };

    state = reduce(
      state,
      "banana",
      cardPlayed(0, redThirteen, redThirteen),
    ).nextState!;
    state = reduce(state, "banana", cardPlayed(1, wizard, wizard)).nextState!;

    const trick = reduce(state, "banana", {
      type: "ProgressEvent",
      action: "TrickWon",
      playerId: 1,
      fields: { tricksWon: 1, trickedCards: [redThirteen, wizard] },
    });
    expect(trick.action).toEqual({
      kind: "fact",
      fact: {
        type: "TRICK_ENDED",
        lobbyId: "banana",
        actorId: 1,
        round: 2,
        winnerBid: 1,
        winnerTricksWon: 1,
        winnerJustBusted: false,
        winnerHitBid: true,
        allJesters: false,
        winningCard: wizard,
        winningCardIsTrump: false,
        target: { playerId: 0, card: redThirteen, isTrump: true },
        isSteal: true,
      },
    });
  });

  it("ignores TrickWon when winnerId does not match tracked currentWinner", () => {
    let state = createMatchState();
    const redTen: Card = { type: "Standard", color: "Red", rank: 10 };

    state = reduce(state, "banana", cardPlayed(0, redTen, redTen)).nextState!;
    const trick = reduce(state, "banana", {
      type: "ProgressEvent",
      action: "TrickWon",
      playerId: 1,
      fields: { tricksWon: 1, trickedCards: [redTen] },
    });
    expect(trick.action).toEqual({ kind: "ignore" });
    expect(trick.nextState?.trick.winner).toBeNull();
  });

  it("emits NO_TRUMP on Jester round, ROUND_ENDED on RoundScored, and GAME_ENDED on GameEnded", () => {
    let state = createMatchState(2);
    const noTrump = reduce(
      state,
      "banana",
      roundStarted(2, { type: "Jester", card: { type: "Jester", id: 1 } }),
    );
    expect(noTrump.action).toEqual({
      kind: "fact",
      fact: {
        type: "TRUMP_REVEALED",
        lobbyId: "banana",
        round: 2,
        kind: "NO_TRUMP",
      },
    });
    state = noTrump.nextState!;

    const scored1 = reduce(state, "banana", {
      type: "ProgressEvent",
      action: "RoundScored",
      fields: {
        playersIds: [0, 1],
        scoreboard: {
          "0": [{ round: 1, bid: 1, score: 30 }],
          "1": [{ round: 1, bid: 0, score: -10 }],
        },
      },
    });
    expect(scored1.action).toEqual({
      kind: "fact",
      fact: {
        type: "ROUND_ENDED",
        lobbyId: "banana",
        round: 1,
        actorId: 0,
        targetId: 1,
        topGain: 30,
        worstLoss: -10,
        bustedCount: 1,
        hitCount: 1,
        allHit: false,
        allBusted: false,
        leadChanged: false,
        leaderId: 0,
        leaderScore: 30,
        leaderMargin: 40,
      },
    });
    state = scored1.nextState!;

    const scored2 = reduce(state, "banana", {
      type: "ProgressEvent",
      action: "RoundScored",
      fields: {
        playersIds: [0, 1],
        scoreboard: {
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
    expect(scored2.action).toMatchObject({
      kind: "fact",
      fact: {
        type: "ROUND_ENDED",
        round: 2,
        actorId: 1,
        targetId: 0,
        topGain: 40,
        worstLoss: -20,
        leadChanged: true,
        leaderId: 1,
        leaderScore: 30,
        leaderMargin: 20,
      },
    });
    state = scored2.nextState!;

    const ended = reduce(state, "banana", {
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
        lobbyId: "banana",
        actorId: 1,
        targetId: 0,
        winnerScore: 30,
        secondScore: 10,
        lastScore: 10,
        margin: 20,
        isCloseGame: true,
        isLandslide: false,
        isTie: false,
      },
    });
  });
});
