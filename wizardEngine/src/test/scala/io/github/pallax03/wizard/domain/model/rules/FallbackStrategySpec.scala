package io.github.pallax03.wizard.domain.model.rules

import scala.util.Random

import io.github.pallax03.wizard.domain.model.basic.*
import io.github.pallax03.wizard.domain.model.basic.bidding.{Bids, Tricks}
import io.github.pallax03.wizard.domain.model.basic.cards.{Card, Hands}
import io.github.pallax03.wizard.domain.model.basic.gameplay.{Round, Table as GameTable, next}
import io.github.pallax03.wizard.domain.model.core.GameAction
import io.github.pallax03.wizard.domain.model.core.state.{
  GameState,
  PlayerCoreState,
  ServerCoreState
}

import org.scalacheck.Gen
import org.scalatestplus.scalacheck.ScalaCheckPropertyChecks

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class FallbackStrategySpec extends AnyWordSpec with Matchers with ScalaCheckPropertyChecks:
  import WizardModelGenerators.{genHand, genPlayers}
  private def freshRng: Random = new Random(42L)

  private val p1 = PlayerId(1)
  private val p2 = PlayerId(2)
  private val p3 = PlayerId(3)
  private val players = List(p1, p2, p3)
  private val hand = (One of Red) - (Five of Blue) - jester
  private val core = PlayerCoreState.from(
    ServerCoreState.initialize(players, Round.start).copy(hands = handsOf(p1 holds hand)),
    p1
  )

  "FallbackStrategy" when:
    "handling ChoosingTrump" should:
      "return a ResolveTrumpColor action with a valid color for the dealer" in:
        given Random = freshRng
        val state = GameState.ChoosingTrump(core)
        FallbackStrategy.fallbackMove(state, p1) match
          case Some(GameAction.ResolveTrumpColor(playerId, color)) =>
            playerId shouldBe p1
            Card.Color.values should contain(color)
          case other => fail(s"Expected ResolveTrumpColor, got $other")

      "return None for a non-dealer" in:
        val state = GameState.ChoosingTrump(core)
        FallbackStrategy.fallbackMove(state, p2) shouldBe None

    "handling Bidding" should:
      "return a PlaceBid action within [0, round] avoiding the forbidden Hook Rule bid" in:
        given Random = freshRng
        val round3Core = core.copy(round = Round.start.next.next)
        val bids = Bids.empty + (p2 -> 1) + (p3 -> 1)
        val state = GameState.Bidding(round3Core, bids, p1)
        FallbackStrategy.fallbackMove(state, p1) match
          case Some(GameAction.PlaceBid(playerId, bid)) =>
            playerId shouldBe p1
            bid should be >= 0
            bid should be <= 3
            bid should not be 1
          case other => fail(s"Expected PlaceBid, got $other")

      "return None when it is not the player's turn" in:
        val state = GameState.Bidding(core, Bids.empty, p2)
        FallbackStrategy.fallbackMove(state, p1) shouldBe None

    "handling Playing" should:
      "return the first legal card respecting following color" in:
        given Random = freshRng
        val table = GameTable.empty + (p2 plays (Ten of Blue))
        val state = GameState.Playing(core, Bids.empty, table, p1, Tricks.empty)
        FallbackStrategy.fallbackMove(state, p1) match
          case Some(GameAction.PlayCard(playerId, card)) =>
            playerId shouldBe p1
            List(Five of Blue, jester) should contain(card)
          case other => fail(s"Expected PlayCard, got $other")

      "return the single card when only one card is in hand" in:
        val singleCore = core.copy(hand = (Seven of Green).asHand)
        val state = GameState.Playing(singleCore, Bids.empty, GameTable.empty, p1, Tricks.empty)
        FallbackStrategy.fallbackMove(state, p1) shouldBe Some(
          GameAction.PlayCard(p1, Seven of Green)
        )

      "return None for GameState.Ended" in:
        val ended = GameState.Ended(players, Scoreboard.empty)
        FallbackStrategy.fallbackMove(ended, p1) shouldBe None

    "verifying structural invariants" should:
      "always produce a legal action for the active player and None otherwise" in:
        forAll(genPlayers, Gen.chooseNum(1, 5), genHand(1, 5), Gen.chooseNum(0L, 10000L)) {
          (ps, roundInt, h, seed) =>
            val round = (1 until roundInt).foldLeft(Round.start)((r, _) => r.next)
            val turnPlayer = ps.head
            val nonTurnPlayer = ps(1)
            val stateCore = PlayerCoreState.from(
              ServerCoreState
                .initialize(ps, round)
                .copy(hands = Hands(ps.map(_ -> h).toMap)),
              turnPlayer
            )

            val dealer = stateCore.dealerId
            val nonDealer = ps.find(_ != dealer).get
            val choosing = GameState.ChoosingTrump(stateCore)
            given Random = new Random(seed)
            FallbackStrategy.fallbackMove(choosing, dealer) match
              case Some(GameAction.ResolveTrumpColor(pid, color)) =>
                pid shouldBe dealer
                Card.Color.values should contain(color)
              case other => fail(s"Expected ResolveTrumpColor, got $other")
            FallbackStrategy.fallbackMove(choosing, nonDealer) shouldBe None

            val preBids = ps.tail.foldLeft(Bids.empty)((acc, p) => acc + (p place 0))
            val bidding = GameState.Bidding(stateCore, preBids, turnPlayer)
            FallbackStrategy.fallbackMove(bidding, turnPlayer) match
              case Some(GameAction.PlaceBid(pid, b)) =>
                pid shouldBe turnPlayer
                b.validateBid(round, preBids, ps.size).isRight shouldBe true
              case other => fail(s"Expected PlaceBid, got $other")
            FallbackStrategy.fallbackMove(bidding, nonTurnPlayer) shouldBe None

            val playing =
              GameState.Playing(stateCore, preBids, GameTable.empty, turnPlayer, Tricks.empty)
            FallbackStrategy.fallbackMove(playing, turnPlayer) match
              case Some(GameAction.PlayCard(pid, card)) =>
                pid shouldBe turnPlayer
                card.validateAgainst(GameTable.empty, h).isRight shouldBe true
              case other => fail(s"Expected PlayCard, got $other")
            FallbackStrategy.fallbackMove(playing, nonTurnPlayer) shouldBe None
        }
