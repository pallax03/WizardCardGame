package io.github.pallax03.wizard.adapters.outbound.prolog

import io.github.pallax03.wizard.domain.lobby.BotsDifficulty
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.basic.bidding.{Bid, Trick}
import io.github.pallax03.wizard.domain.model.basic.cards.*
import io.github.pallax03.wizard.domain.model.basic.gameplay.{Table, Trump}

object WizardTermMapper:

  final val NO_VALUE: String = "none"

  /** Snapshot of an opponent passed inside `play_state`. */
  final case class OppSnapshot(
      playerId: PlayerId,
      bid: Bid,
      tricks: Trick,
      cardsLeft: Int,
      reliabilityX100: Int
  )

  def difficultyTerm(difficulty: BotsDifficulty): String = difficulty match
    case BotsDifficulty.Dumb       => "dumb"
    case BotsDifficulty.Hard       => "hard"
    case BotsDifficulty.Impossible => "impossible"

  private def pidTerm(pid: PlayerId): String = pid.toInt.toString

  def cardsTerm(cards: List[Card]): String = cards.map(cardTerm).mkString("[", ",", "]")

  def cardTerm(card: Option[Card]): String = card.map(cardTerm).getOrElse(NO_VALUE)

  def cardTerm(card: Card): String = card match
    case card: SpecialCard          => card.getClass.getSimpleName.toLowerCase
    case Card.Standard(color, rank) => s"card(${rank.value},${colorTerm(color)})"

  def trumpColorTerm(trump: Trump): String = colorTerm(trump.effectiveColor)

  def colorTerm(color: Card.Color): String = color.toString.toLowerCase

  def colorTerm(color: Option[Card.Color]): String = color.map(colorTerm).getOrElse(NO_VALUE)

  private def playsTerm(plays: List[(PlayerId, Card)]): String =
    plays.map((pid, c) => s"play(${pidTerm(pid)},${cardTerm(c)})").mkString("[", ",", "]")

  private def tablePlaysTerm(table: Table): String =
    playsTerm(table.playedCards.map(c => table.playerOf(c) -> c))

  private def trickHistoryTerm(history: List[Table]): String =
    history.map(tablePlaysTerm).mkString("[", ",", "]")

  def gameCtxTerm(
      roundNumber: Int,
      maxRounds: Int,
      turnOrder: List[PlayerId],
      myPid: PlayerId,
      scores: List[(PlayerId, Int)]
  ): String =
    val orderT = turnOrder.map(pidTerm).mkString("[", ",", "]")
    val scoresT = scores.map((p, s) => s"score(${pidTerm(p)},$s)").mkString("[", ",", "]")
    s"game_ctx($roundNumber,$maxRounds,$orderT,${pidTerm(myPid)},$scoresT)"

  def bidStateTerm(
      hand: List[Card],
      trump: Trump,
      seatIndex: Int,
      bidsPlaced: Int,
      otherBidsSum: Int,
      oppBids: List[(PlayerId, Bid)]
  ): String =
    val oppBidsT = oppBids.map((p, b) => s"bid(${pidTerm(p)},$b)").mkString("[", ",", "]")
    s"bid_state(${cardsTerm(hand)},${trumpColorTerm(trump)},${cardTerm(trump.card)},$seatIndex,$bidsPlaced,$otherBidsSum,$oppBidsT)"

  def playStateTerm(
      hand: List[Card],
      tablePlays: List[(PlayerId, Card)],
      trickHistory: List[Table],
      trump: Trump,
      myBid: Bid,
      myTricks: Trick,
      remainingOpps: List[PlayerId],
      allOpps: List[OppSnapshot]
  ): String =
    val remT = remainingOpps.map(pidTerm).mkString("[", ",", "]")
    val oppT = allOpps
      .map(o =>
        s"opp(${pidTerm(o.playerId)},${o.bid},${o.tricks},${o.cardsLeft},${o.reliabilityX100})"
      )
      .mkString("[", ",", "]")
    s"play_state(${cardsTerm(hand)},${playsTerm(tablePlays)},${trickHistoryTerm(
        trickHistory
      )},${cardTerm(trump.card)},${trumpColorTerm(trump)},$myBid,$myTricks,$remT,$oppT)"
