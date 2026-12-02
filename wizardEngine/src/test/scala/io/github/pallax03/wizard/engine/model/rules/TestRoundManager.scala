package io.github.pallax03.wizard.engine.model.rules

import io.github.pallax03.wizard.engine.model.basic.*
import io.github.pallax03.wizard.engine.model.core.state.{GameState, ServerCoreState}
import io.github.pallax03.wizard.engine.model.core.{GameActionError, GameException}

import org.scalatest.OptionValues
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class TestRoundManager extends AnyWordSpec with Matchers with OptionValues:

  import cards.*
  import gameplay.*
  "RoundManager" when:
    val p1: PlayerId = PlayerId(1)
    val p2: PlayerId = PlayerId(2)
    val p3: PlayerId = PlayerId(3)

    val playersIds: List[PlayerId] = List(p1, p2, p3)
    "managing turn order" should:
      "find the next player correctly" in:
        playersIds.nextAfter(p1) shouldBe p2
        playersIds.nextAfter(p3) shouldBe p1

      "fail if current player is not in the list" in:
        an[GameException] shouldBe thrownBy(playersIds.nextAfter(PlayerId(99)))

    "determining the first player of a round" should:
      "rotate correctly based on the round number" in:
        val round = Round.start
        round.firstPlayer(playersIds) shouldBe p1
        round.next.firstPlayer(playersIds) shouldBe p2
        round.next.next.firstPlayer(playersIds) shouldBe p3
        round.next.next.next.firstPlayer(playersIds) shouldBe p1

    "dealing cards" should:
      "distribute the correct amount of cards based on the round" in:
        val initialDeck = Deck.create(new scala.util.Random(42L))
        val round = Round.start
        val (deckAfter, (hands, trump)) = round.deal(playersIds).run(initialDeck).value

        hands.getHand(p1).toList should have length 1
        hands.getHand(p2).toList should have length 1
        trump should not be Trump.Absent
        deckAfter.cards should have length (Deck.TOTAL_SIZE - 3 - 1)

      "handle deals where no cards are left for the trump card" in:
        val initialDeck = Deck.create(new scala.util.Random(42L))
        val maxRound = (1 until 20).foldLeft(Round.start)((r, _) => r.next)

        val (deckAfter, (hands, trump)) = maxRound.deal(playersIds).run(initialDeck).value

        hands.getHand(p1).toList should have length 20
        trump shouldBe Trump.Absent
        deckAfter.cards shouldBe empty
        maxRound.isLastRound(playersIds.size) shouldBe true

      "popped trump should not be in deck or in any player's hand" in:
        val initialDeck = Deck.create(new scala.util.Random(42L))
        val round = Round.start.next.next.next.next.next.next
        val (deckAfter, (hands, trump)) = round.deal(playersIds).run(initialDeck).value

        val t = trump.card.value
        deckAfter.cards should not contain t
        playersIds.foreach: player =>
          hands.getHand(player).toList should not contain t

    "validating the turn of a player" should:
      "succeed if the action player matches the expected player" in:
        val expected = p2
        expected.validateTurnOf(p2) shouldBe Right(())

      "fail with NotYourTurn if the action player is different" in:
        p2.validateTurnOf(p1) shouldBe Left(GameActionError.NotYourTurn(p2))

    "initializing a new round" should:
      def deckWithTrump(pred: Card => Boolean): Deck =
        Iterator
          .from(0)
          .map(s => Deck.create(new scala.util.Random(s)))
          .find(d => pred(d.cards(playersIds.size)))
          .get

      "correctly transition to Bidding state" in:
        val round = Round.start
        val deck = deckWithTrump:
          case _: Card.Standard => true
          case _                => false
        val expectedTrump = Option(deck.cards(playersIds.size)).asTrump

        round
          .initialize(deck)
          .runA(ServerCoreState.initialize(playersIds, round))
          .value match
          case biddingState: GameState.Bidding[?] =>
            biddingState.core.hands.getHand(p1).toList should have length 1
            biddingState.playerTurn shouldBe p1
            biddingState.core.trump shouldBe expectedTrump
          case other => fail(s"Expected GameState.Bidding, got $other")

      "correctly transition to ChoosingTrump state" in:
        val round = Round.start
        val deck = deckWithTrump(_.isWizard)
        val expectedTrump = Option(deck.cards(playersIds.size)).asTrump

        round
          .initialize(deck)
          .runA(ServerCoreState.initialize(playersIds, round))
          .value match
          case choosingState: GameState.ChoosingTrump[?] =>
            choosingState.core.hands.getHand(p1).toList should have length 1
            choosingState.core.trump shouldBe expectedTrump
          case other => fail(s"Expected GameState.Bidding, got $other")
