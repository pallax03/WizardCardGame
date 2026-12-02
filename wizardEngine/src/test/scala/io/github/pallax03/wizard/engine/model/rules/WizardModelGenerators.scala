package io.github.pallax03.wizard.engine.model.rules

import scala.util.Random

import io.github.pallax03.wizard.engine.model.basic.*
import io.github.pallax03.wizard.engine.model.basic.cards.*
import io.github.pallax03.wizard.engine.model.basic.gameplay.*

import org.scalacheck.Gen

/** ScalaCheck generators for Wizard domain value objects and valid round states. */
object WizardModelGenerators:

  private val canonicalDeckCards: List[Card] = Deck.create(new Random(0L)).cards

  val genColor: Gen[Card.Color] = Gen.oneOf(Card.Color.values.toSeq)

  val genRank: Gen[Card.Rank] = Gen.oneOf(Card.Rank.values.toSeq)

  val genStandardCard: Gen[Card.Standard] =
    for
      c <- genColor
      r <- genRank
    yield Card.Standard(c, r)

  val genWizard: Gen[Card.Wizard] = Gen.chooseNum(0, Deck.TOTAL_WIZARD - 1).map(Card.Wizard.apply)

  val genJester: Gen[Card.Jester] = Gen.chooseNum(0, Deck.TOTAL_JESTER - 1).map(Card.Jester.apply)

  val genCard: Gen[Card] = Gen.frequency(
    13 -> genStandardCard,
    1 -> genWizard,
    1 -> genJester
  )

  val genPlayers: Gen[List[PlayerId]] =
    Gen.chooseNum(3, 6).map(n => (0 until n).map(PlayerId.apply).toList)

  val genValidDealParams: Gen[(List[PlayerId], Round, Long)] =
    for
      players <- genPlayers
      maxRound = Deck.TOTAL_SIZE / players.size
      roundNum <- Gen.chooseNum(1, maxRound)
      round = (1 until roundNum).foldLeft(Round.start)((r, _) => r.next)
      seed <- Gen.chooseNum(0L, 100000L)
    yield (players, round, seed)

  def genHand(minSize: Int = 1, maxSize: Int = 10): Gen[Hand] =
    for
      size <- Gen.chooseNum(minSize, maxSize)
      seed <- Gen.chooseNum(0L, 100000L)
      cards = new Random(seed).shuffle(canonicalDeckCards).take(size)
    yield Hand(cards)

  def genTable(players: List[PlayerId]): Gen[Table] =
    import BasicTestDSL.plays
    for
      count <- Gen.chooseNum(0, players.size)
      seed <- Gen.chooseNum(0L, 100000L)
      cards = new Random(seed).shuffle(canonicalDeckCards).take(count)
    yield players.zip(cards).foldLeft(Table.empty) { case (t, (p, c)) => t + (p plays c) }
