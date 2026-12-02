package io.github.pallax03.wizard.engine.model.rules

import scala.util.Random

import io.github.pallax03.wizard.engine.model.basic.*
import io.github.pallax03.wizard.engine.model.core.state.{GameState, ServerCoreState}
import io.github.pallax03.wizard.engine.model.core.{GameActionError, GameException}

import org.scalatestplus.scalacheck.ScalaCheckPropertyChecks

import org.scalatest.OptionValues
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class RoundManagerSpec
    extends AnyWordSpec
    with Matchers
    with OptionValues
    with ScalaCheckPropertyChecks:

  import WizardModelGenerators.genValidDealParams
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
      "partition all 60 cards cleanly across hands, trump, and remaining deck" in:
        forAll(genValidDealParams) { (players, round, seed) =>
          val deck = Deck.create(new Random(seed))
          val (remaining, (hands, trump)) = round.deal(players).run(deck).value
          val roundInt: Int = round

          val dealtCards = players.flatMap(p => hands.getHand(p).toList)
          players.foreach(p => hands.getHand(p).toList should have length roundInt)

          val allPartitioned = dealtCards ++ trump.card.toList ++ remaining.cards
          allPartitioned should have length Deck.TOTAL_SIZE
          allPartitioned.distinct should have length Deck.TOTAL_SIZE

          if roundInt * players.size == Deck.TOTAL_SIZE then
            round.isLastRound(players.size) shouldBe true
            trump shouldBe Trump.Absent
            remaining.cards shouldBe empty
          else
            trump should not be Trump.Absent
            val tCard = trump.card.value
            dealtCards should not contain tCard
            remaining.cards should not contain tCard
        }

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
          case other => fail(s"Expected GameState.ChoosingTrump, got $other")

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
          case other => fail(s"Expected GameState.ChoosingTrump, got $other")
