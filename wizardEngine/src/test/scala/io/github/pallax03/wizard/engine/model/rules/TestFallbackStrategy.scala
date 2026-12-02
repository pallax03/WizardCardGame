package io.github.pallax03.wizard.engine.model.rules

import scala.util.Random

import io.github.pallax03.wizard.engine.model.basic.*
import io.github.pallax03.wizard.engine.model.basic.bidding.{Bids, Tricks}
import io.github.pallax03.wizard.engine.model.basic.cards.Card
import io.github.pallax03.wizard.engine.model.basic.gameplay.{Round, Table, next}
import io.github.pallax03.wizard.engine.model.core.GameAction
import io.github.pallax03.wizard.engine.model.core.state.{
  GameState,
  PlayerCoreState,
  ServerCoreState
}

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class TestFallbackStrategy extends AnyWordSpec with Matchers:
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
        val table = Table.empty + (p2 plays (Ten of Blue))
        val state = GameState.Playing(core, Bids.empty, table, p1, Tricks.empty)
        FallbackStrategy.fallbackMove(state, p1) match
          case Some(GameAction.PlayCard(playerId, card)) =>
            playerId shouldBe p1
            List(Five of Blue, jester) should contain(card)
          case other => fail(s"Expected PlayCard, got $other")

      "return the single card when only one card is in hand" in:
        val singleCore = core.copy(hand = (Seven of Green).asHand)
        val state = GameState.Playing(singleCore, Bids.empty, Table.empty, p1, Tricks.empty)
        FallbackStrategy.fallbackMove(state, p1) shouldBe Some(
          GameAction.PlayCard(p1, Seven of Green)
        )

      "return None for GameState.Ended" in:
        val ended = GameState.Ended(players, Scoreboard.empty)
        FallbackStrategy.fallbackMove(ended, p1) shouldBe None
