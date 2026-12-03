package io.github.pallax03.wizard.adapters.outbound.prolog

import scala.util.Random

import io.github.pallax03.wizard.adapters.outbound.prolog.WizardTermMapper.OppSnapshot
import io.github.pallax03.wizard.application.ports.inbound.GameEnginePort
import io.github.pallax03.wizard.application.ports.outbound.AIPort
import io.github.pallax03.wizard.domain.lobby.BotsDifficulty
import io.github.pallax03.wizard.domain.model.basic.bidding.{Bid, Trick}
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.basic.{PlayerId, Scoreboard}
import io.github.pallax03.wizard.domain.model.core.state.{GameState, PlayerCoreState}
import io.github.pallax03.wizard.domain.model.rules.RoundManager.getMaxRound

/**
 * AI adapter connecting the [[AIPort]] contract to the modular Prolog knowledge base.
 *
 * Translates domain game states into Prolog terms via [[WizardTermMapper]] and queries
 * [[WizardPrologEngine]]; phase verification, Hook Rule recovery, and legality filtering
 * are enforced by [[AIPort]].
 *
 * @param seedSupplier Deterministic or random seed generator for controlled stochasticity.
 */
class WizardPrologAdapter(
    inboundPort: GameEnginePort,
    engine: WizardPrologEngine = WizardPrologEngine(),
    seedSupplier: () => Int = () => Random.nextInt()
) extends AIPort(inboundPort):

  /** @inheritdoc */
  override protected def chooseTrump(
      state: GameState.ChoosingTrump[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Card.Color] =
    val players = state.core.playersIds
    engine.chooseTrumpColor(
      difficulty = difficulty,
      hand = state.core.hand,
      roundNumber = state.core.round,
      maxRounds = getMaxRound(players.size),
      turnOrder = players,
      myPid = playerId,
      scores = currentScores(state.core.scoreboard, players),
      seed = nextSeed()
    )

  /** @inheritdoc */
  override protected def computeBid(
      state: GameState.Bidding[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Bid] =
    val players = state.core.playersIds
    engine.placeBid(
      difficulty = difficulty,
      hand = state.core.hand,
      trump = state.core.trump,
      seatIndex = state.bids.size,
      bidsPlaced = state.bids.size,
      otherBidsSum = state.bids.total,
      oppBids = Nil,
      roundNumber = state.core.round,
      maxRounds = getMaxRound(players.size),
      turnOrder = players,
      myPid = playerId,
      scores = currentScores(state.core.scoreboard, players),
      seed = nextSeed()
    )

  /** @inheritdoc */
  override protected def adjustBid(
      state: GameState.Bidding[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty,
      rejectedBid: Bid
  ): Option[Bid] =
    val players = state.core.playersIds
    engine.adjustBid(
      difficulty = difficulty,
      hand = state.core.hand,
      trump = state.core.trump,
      seatIndex = state.bids.size,
      bidsPlaced = state.bids.size,
      otherBidsSum = state.bids.total,
      oppBids = Nil,
      rejectedBid = rejectedBid,
      roundNumber = state.core.round,
      maxRounds = getMaxRound(players.size),
      turnOrder = players,
      myPid = playerId,
      scores = currentScores(state.core.scoreboard, players),
      seed = nextSeed()
    )

  /** @inheritdoc */
  override protected def computeCard(
      state: GameState.Playing[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Card] =
    val hand = state.core.hand
    val players = state.core.playersIds
    val round = state.core.round
    val tablePlays = state.table.playedCards.map(c => state.table.playerOf(c) -> c)
    val alreadyPlayedIds = tablePlays.map(_._1).toSet
    val remainingCount = (players.size - tablePlays.size - 1).max(0)

    val myIdx = players.indexOf(playerId)
    val rotated = players.drop(myIdx + 1) ++ players.take(myIdx)
    val remainingOpps = rotated.take(remainingCount)
    val handSize = hand.toList.size

    val allOpps = rotated.map: pid =>
      val oppBid = state.bids(pid)
      val oppTricks = state.tricksWon(pid)
      val cardsLeft = if alreadyPlayedIds.contains(pid) then (handSize - 1).max(0) else handSize
      val rel = estimateReliability(state.core.scoreboard, pid, oppBid, oppTricks, cardsLeft)
      OppSnapshot(pid, oppBid, oppTricks, cardsLeft, rel)

    engine.bestCard(
      difficulty = difficulty,
      hand = hand,
      tablePlays = tablePlays,
      trickHistory = state.trickHistory,
      trump = state.core.trump,
      myBid = state.bids(playerId),
      myTricks = state.tricksWon(playerId),
      remainingOpps = remainingOpps,
      allOpps = allOpps,
      roundNumber = round,
      maxRounds = getMaxRound(players.size),
      turnOrder = players,
      myPid = playerId,
      scores = currentScores(state.core.scoreboard, players),
      seed = nextSeed()
    )

  private def nextSeed(): Int = seedSupplier() & Int.MaxValue

  /**
   * Computes an opponent's reliability (25..95) directly from their historical round-by-round
   * bid accuracy in [[Scoreboard]], smoothed with a 2-round prior and penalized if already busted.
   */
  private def estimateReliability(
      scoreboard: Scoreboard,
      pid: PlayerId,
      currentBid: Bid,
      currentTricks: Trick,
      cardsLeft: Int
  ): Int =
    val history = scoreboard(pid).toList.sortBy(_._1)
    val (_, sumRoundScores) = history.foldLeft((0, 0)):
      case ((prevScore, acc), (_, (cumScore, _))) =>
        val delta = cumScore - prevScore
        val roundSignal =
          if delta > 0 then 105
          else
            val missTricks = (-delta) / 10
            if missTricks <= 1 then 45
            else if missTricks == 2 then 15
            else 0
        (cumScore, acc + roundSignal)

    val smoothed = (160 + sumRoundScores) / (2 + history.size)
    val bustedInRound = currentTricks > currentBid || (currentBid - currentTricks) > cardsLeft
    val adjusted = if bustedInRound then smoothed - 25 else smoothed
    adjusted.max(25).min(95)

  private def currentScores(
      scoreboard: Scoreboard,
      players: List[PlayerId]
  ): List[(PlayerId, Int)] =
    players.map: pid =>
      val latestScore = scoreboard(pid).maxByOption(_._1).map(_._2._1).getOrElse(0)
      pid -> latestScore
