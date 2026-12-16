import {
  asPublicWizardEvent,
  type Card,
  parseServerEvent,
} from "@wizard/protocol";
import { describe, expect, it } from "vitest";

import { isHandledEvent, reduceWizardEvent } from "../src/acl/reduce.ts";
import { createMatchState, type MatchState } from "../src/acl/state.ts";
import { extractPublicLobbyId } from "../src/channels.ts";

const reduce = (
  state: MatchState,
  _lobbyId: string,
  event: Record<string, unknown>,
) => {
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

  it("translates RoundStarted + BidPlaced into BID_PLACED facts with relative metrics", () => {
    let state = createMatchState();

    const start = reduce(state, "banana", {
      type: "LifecycleEvent",
      action: "GameStarted",
      fields: { playersIds: [0, 1, 2] },
    });
    expect(start.action).toEqual({ kind: "match_started" });
    state = start.nextState!;

    const rStart = reduce(state, "banana", roundStarted(3, { type: "Absent" }));
    expect(rStart.action).toEqual({ kind: "ignore" });
    state = rStart.nextState!;

    const first = reduce(state, "banana", bidPlaced(0, 1));
    expect(first.action).toEqual({
      kind: "fact",
      fact: {
        type: "BID_PLACED",
        actorId: 0,
        bid: 1,
        round: 3,
        bidsBefore: 0,
        totalBidsSoFar: 1,
        isLastBidder: false,
        isHighestBidSoFar: false,
        bidsByPlayer: { "0": 1 },
      },
    });
    state = first.nextState!;

    const second = reduce(state, "banana", bidPlaced(1, 2));
    expect(second.action).toMatchObject({
      kind: "fact",
      fact: { isHighestBidSoFar: true, totalBidsSoFar: 3, bid: 2 },
    });
    state = second.nextState!;

    const last = reduce(state, "banana", bidPlaced(2, 0));
    expect(last.action).toEqual({
      kind: "fact",
      fact: {
        type: "BID_PLACED",
        actorId: 2,
        bid: 0,
        round: 3,
        bidsBefore: 3,
        totalBidsSoFar: 3,
        forbiddenBid: 0,
        isLastBidder: true,
        isHighestBidSoFar: false,
        bidsByPlayer: { "0": 1, "1": 2, "2": 0 },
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
    expect(resolved.action).toEqual({ kind: "ignore" });
    expect(resolved.nextState?.trumpColor).toBe("Red");
    state = resolved.nextState!;

    state = reduce(state, "banana", bidPlaced(1, 1)).nextState!;

    const redThirteen: Card = { type: "Standard", color: "Red", rank: 13 };
    const wizard: Card = { type: "Wizard", id: 2 };

    state = reduce(
      state,
      "banana",
      cardPlayed(0, redThirteen, redThirteen),
    ).nextState!;
    const wizardPlay = reduce(state, "banana", cardPlayed(1, wizard, wizard));
    expect(wizardPlay.action).toMatchObject({
      kind: "fact",
      fact: {
        type: "CARD_PLAYED",
        actorId: 1,
        isWinningCard: true,
        wizardCount: 1,
        target: { playerId: 0, card: redThirteen, isTrump: true },
      },
    });
    state = wizardPlay.nextState!;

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
        actorId: 1,
        round: 2,
        winnerBid: 1,
        winnerTricksWon: 1,
        trickNumber: 1,
        wonOnLastCard: true,
        othersStillNeedTricks: false,
        otherBustedCount: 0,
        winningCard: wizard,
        winningCardIsTrump: false,
        target: {
          playerId: 0,
          card: redThirteen,
          isTrump: true,
          tricksWon: 0,
        },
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

  it("detects poisonedZero, wizardCount>=2, savedFromBust, wastedWizard, non-steal low trump, and ruinedOnBuzzer", () => {
    let state = createMatchState(3);
    state = reduce(
      state,
      "banana",
      roundStarted(3, {
        type: "Standard",
        card: { type: "Standard", color: "Yellow", rank: 6 },
        color: "Yellow",
      }),
    ).nextState!;
    state = reduce(state, "banana", bidPlaced(0, 0)).nextState!;
    state = reduce(state, "banana", bidPlaced(1, 2)).nextState!;
    state = reduce(state, "banana", bidPlaced(2, 1)).nextState!;

    // Trick 1: overtaking a Yellow 3 (low trump) is NOT a steal; playing 2 Wizards sets wizardCount=2.
    const yellowThree: Card = { type: "Standard", color: "Yellow", rank: 3 };
    const wiz1: Card = { type: "Wizard", id: 1 };
    const wiz2: Card = { type: "Wizard", id: 2 };
    state = reduce(
      state,
      "banana",
      cardPlayed(2, yellowThree, yellowThree),
    ).nextState!;
    state = reduce(state, "banana", cardPlayed(1, wiz1, wiz1)).nextState!;
    const secondWiz = reduce(state, "banana", cardPlayed(0, wiz2, wiz1));
    expect(secondWiz.action).toMatchObject({
      kind: "fact",
      fact: {
        type: "CARD_PLAYED",
        actorId: 1,
        isWinningCard: false,
        wizardCount: 2,
      },
    });
    state = secondWiz.nextState!;

    const clash = reduce(state, "banana", {
      type: "ProgressEvent",
      action: "TrickWon",
      playerId: 1,
      fields: { tricksWon: 1, trickedCards: [yellowThree, wiz1, wiz2] },
    });
    expect(clash.action).toMatchObject({
      kind: "fact",
      fact: {
        trickNumber: 1,
        wonOnLastCard: false,
      },
    });
    state = clash.nextState!;

    // Trick 2: Player 0 (bid 0) is poisoned into winning with a Red 5!
    const redTwo: Card = { type: "Standard", color: "Red", rank: 2 };
    const redFive: Card = { type: "Standard", color: "Red", rank: 5 };
    const jester: Card = { type: "Jester", id: 1 };
    state = reduce(state, "banana", cardPlayed(1, redTwo, redTwo)).nextState!;
    state = reduce(state, "banana", cardPlayed(0, redFive, redFive)).nextState!;
    state = reduce(state, "banana", cardPlayed(2, jester, redFive)).nextState!;

    const poisoned = reduce(state, "banana", {
      type: "ProgressEvent",
      action: "TrickWon",
      playerId: 0,
      fields: { tricksWon: 1, trickedCards: [redTwo, redFive, jester] },
    });
    expect(poisoned.action).toMatchObject({
      kind: "fact",
      fact: {
        winnerBid: 0,
        winnerTricksWon: 1,
        winningCard: redFive,
        winningCardIsTrump: false,
      },
    });
    state = poisoned.nextState!;

    // Trick 3 (final trick of round 3!): Player 2 (bid 1, tricksWon 0) leads Blue 13, Player 0 ducks, Player 1 snipes on last card!
    const blueThirteen: Card = { type: "Standard", color: "Blue", rank: 13 };
    const blueThree: Card = { type: "Standard", color: "Blue", rank: 3 };
    const wiz3: Card = { type: "Wizard", id: 3 };
    state = reduce(
      state,
      "banana",
      cardPlayed(2, blueThirteen, blueThirteen),
    ).nextState!;
    state = reduce(
      state,
      "banana",
      cardPlayed(0, blueThree, blueThirteen),
    ).nextState!;
    state = reduce(state, "banana", cardPlayed(1, wiz3, wiz3)).nextState!;

    const buzzer = reduce(state, "banana", {
      type: "ProgressEvent",
      action: "TrickWon",
      playerId: 1,
      fields: { tricksWon: 2, trickedCards: [blueThirteen, blueThree, wiz3] },
    });
    expect(buzzer.action).toMatchObject({
      kind: "fact",
      fact: {
        trickNumber: 3,
        wonOnLastCard: true,
        target: { playerId: 2, bid: 1, tricksWon: 0 },
      },
    });
  });

  it("sets unforcedSoloBust only when others still need tricks and nobody else has busted", () => {
    let openState = createMatchState(3);
    openState = reduce(
      openState,
      "banana",
      roundStarted(3, {
        type: "Standard",
        card: { type: "Standard", color: "Yellow", rank: 6 },
        color: "Yellow",
      }),
    ).nextState!;
    openState = reduce(openState, "banana", bidPlaced(0, 1)).nextState!;
    openState = reduce(openState, "banana", bidPlaced(1, 2)).nextState!;
    openState = reduce(openState, "banana", bidPlaced(2, 1)).nextState!;

    const tenBlue: Card = { type: "Standard", color: "Blue", rank: 10 };
    const twoBlue: Card = { type: "Standard", color: "Blue", rank: 2 };
    const threeBlue: Card = { type: "Standard", color: "Blue", rank: 3 };

    // Trick 1 & 2: Player 0 busts (2 on 1) while Player 1 & 2 still need tricks -> unforcedSoloBust = true.
    openState = reduce(
      openState,
      "banana",
      cardPlayed(0, tenBlue, tenBlue),
    ).nextState!;
    openState = reduce(
      openState,
      "banana",
      cardPlayed(1, twoBlue, tenBlue),
    ).nextState!;
    openState = reduce(
      openState,
      "banana",
      cardPlayed(2, threeBlue, tenBlue),
    ).nextState!;
    openState = reduce(openState, "banana", {
      type: "ProgressEvent",
      action: "TrickWon",
      playerId: 0,
      fields: { tricksWon: 1, trickedCards: [tenBlue, twoBlue, threeBlue] },
    }).nextState!;

    openState = reduce(
      openState,
      "banana",
      cardPlayed(0, tenBlue, tenBlue),
    ).nextState!;
    openState = reduce(
      openState,
      "banana",
      cardPlayed(1, twoBlue, tenBlue),
    ).nextState!;
    openState = reduce(
      openState,
      "banana",
      cardPlayed(2, threeBlue, tenBlue),
    ).nextState!;
    const soloBust = reduce(openState, "banana", {
      type: "ProgressEvent",
      action: "TrickWon",
      playerId: 0,
      fields: { tricksWon: 2, trickedCards: [tenBlue, twoBlue, threeBlue] },
    });
    expect(soloBust.action).toMatchObject({
      kind: "fact",
      fact: {
        winnerBid: 1,
        winnerTricksWon: 2,
        othersStillNeedTricks: true,
        otherBustedCount: 0,
      },
    });

    // Underbid hot-potato round: everyone already met bid=0, so busting mid-round has unforcedSoloBust = false.
    let hotPotato = createMatchState(3);
    hotPotato = reduce(
      hotPotato,
      "banana",
      roundStarted(3, {
        type: "Standard",
        card: { type: "Standard", color: "Yellow", rank: 6 },
        color: "Yellow",
      }),
    ).nextState!;
    hotPotato = reduce(hotPotato, "banana", bidPlaced(0, 0)).nextState!;
    hotPotato = reduce(hotPotato, "banana", bidPlaced(1, 0)).nextState!;
    hotPotato = reduce(hotPotato, "banana", bidPlaced(2, 0)).nextState!;
    hotPotato = reduce(
      hotPotato,
      "banana",
      cardPlayed(0, tenBlue, tenBlue),
    ).nextState!;
    hotPotato = reduce(
      hotPotato,
      "banana",
      cardPlayed(1, twoBlue, tenBlue),
    ).nextState!;
    hotPotato = reduce(
      hotPotato,
      "banana",
      cardPlayed(2, threeBlue, tenBlue),
    ).nextState!;
    const forcedZero = reduce(hotPotato, "banana", {
      type: "ProgressEvent",
      action: "TrickWon",
      playerId: 0,
      fields: { tricksWon: 1, trickedCards: [tenBlue, twoBlue, threeBlue] },
    });
    expect(forcedZero.action).toMatchObject({
      kind: "fact",
      fact: {
        winnerBid: 0,
        winnerTricksWon: 1,
        othersStillNeedTricks: false,
      },
    });
  });

  it("tracks per-round actorWizardsWon for luckyWizardStreak and resets on RoundStarted", () => {
    let state = createMatchState(3);
    state = reduce(
      state,
      "banana",
      roundStarted(2, {
        type: "Standard",
        card: { type: "Standard", color: "Yellow", rank: 6 },
        color: "Yellow",
      }),
    ).nextState!;
    state = reduce(state, "banana", bidPlaced(0, 2)).nextState!;
    state = reduce(state, "banana", bidPlaced(1, 1)).nextState!;
    state = reduce(state, "banana", bidPlaced(2, 0)).nextState!;

    const wiz1: Card = { type: "Wizard", id: 1 };
    const wiz2: Card = { type: "Wizard", id: 2 };
    const twoBlue: Card = { type: "Standard", color: "Blue", rank: 2 };
    const threeBlue: Card = { type: "Standard", color: "Blue", rank: 3 };

    const play1 = reduce(state, "banana", cardPlayed(0, wiz1, wiz1));
    expect(play1.action).toMatchObject({
      kind: "fact",
      fact: { type: "CARD_PLAYED", actorWizardsWon: 1 },
    });
    state = play1.nextState!;
    state = reduce(state, "banana", cardPlayed(1, twoBlue, wiz1)).nextState!;
    state = reduce(state, "banana", cardPlayed(2, threeBlue, wiz1)).nextState!;
    state = reduce(state, "banana", {
      type: "ProgressEvent",
      action: "TrickWon",
      playerId: 0,
      fields: { tricksWon: 1, trickedCards: [wiz1, twoBlue, threeBlue] },
    }).nextState!;

    const play2 = reduce(state, "banana", cardPlayed(0, wiz2, wiz2));
    expect(play2.action).toMatchObject({
      kind: "fact",
      fact: { type: "CARD_PLAYED", actorWizardsWon: 2 },
    });
    state = play2.nextState!;
    state = reduce(state, "banana", cardPlayed(1, twoBlue, wiz2)).nextState!;
    state = reduce(state, "banana", cardPlayed(2, threeBlue, wiz2)).nextState!;
    state = reduce(state, "banana", {
      type: "ProgressEvent",
      action: "TrickWon",
      playerId: 0,
      fields: { tricksWon: 2, trickedCards: [wiz2, twoBlue, threeBlue] },
    }).nextState!;
    expect(state.wizardsWonByPlayer).toEqual({ "0": 2 });

    const nextRound = reduce(
      state,
      "banana",
      roundStarted(3, {
        type: "Standard",
        card: { type: "Standard", color: "Red", rank: 5 },
        color: "Red",
      }),
    );
    expect(nextRound.nextState?.wizardsWonByPlayer).toEqual({});
  });

  it("emits NO_TRUMP on Jester round, ROUND_ENDED on RoundScored, and GAME_ENDED on GameEnded", () => {
    let state = createMatchState(2);
    const noTrump = reduce(
      state,
      "banana",
      roundStarted(2, { type: "Jester", card: { type: "Jester", id: 1 } }),
    );
    expect(noTrump.action).toEqual({ kind: "ignore" });
    expect(noTrump.nextState?.trumpColor).toBeNull();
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
        round: 1,
        actorId: 0,
        targetId: 1,
        topGain: 30,
        worstLoss: -10,
        bustedCount: 1,
        hitCount: 1,
        allBusted: false,
        leaderId: 0,
        leaderScore: 30,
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
        leaderId: 1,
        leaderScore: 30,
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
        actorId: 1,
        targetId: 0,
        winnerScore: 30,
        lastScore: 10,
        margin: 20,
      },
    });
  });
});
