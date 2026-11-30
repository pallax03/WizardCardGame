package io.github.pallax03.wizard.engine.adapters.prolog

import scala.util.Random

import io.github.pallax03.wizard.engine.adapters.prolog.WizardTermMapper.OppSnapshot
import io.github.pallax03.wizard.engine.lobby.BotsDifficulty
import io.github.pallax03.wizard.engine.model.basic.bidding.{Bid, Trick}
import io.github.pallax03.wizard.engine.model.basic.cards.Card
import io.github.pallax03.wizard.engine.model.basic.{PlayerId, Scoreboard}
import io.github.pallax03.wizard.engine.model.core.state.{GameState, PlayerGameState}
import io.github.pallax03.wizard.engine.model.rules.BiddingRules.*
import io.github.pallax03.wizard.engine.model.rules.RoundManager.getMaxRound
import io.github.pallax03.wizard.engine.model.rules.TableRules.legalCards
import io.github.pallax03.wizard.engine.ports.{AIPort, InboundPort}

/**
 * AI adapter connecting the [[AIPort]] contract to the modular Prolog knowledge base.
 *
 * Implements a defensive safety pipeline over raw Prolog responses:
 *  1. Phase Verification: Ensures queries only execute within matching [[PlayerGameState]] phases.
 *  2. Hook Rule Compliance: If Prolog's initial bid violates dealer constraints ([[BiddingRules.validateBid]]),
 *     queries `adjustBid` to guarantee a rule-compliant bid.
 *  3. Move Legality Filtering: Filters Prolog card recommendations against [[Hand.legalCards]] to
 *     prevent illegal table plays.
 * @param seedSupplier Deterministic or random seed generator for controlled stochasticity.
 */
class WizardPrologAdapter(
    inboundPort: InboundPort,
    engine: WizardPrologEngine = WizardPrologEngine(),
    seedSupplier: () => Int = () => Random.nextInt()
) extends AIPort(inboundPort):

  /** @inheritdoc */
  override protected def resolveTrumpColorLogic(
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): PartialFunction[PlayerGameState, Option[Card.Color]] =
    case state @ GameState.ChoosingTrump(_) =>
      val players = state.core.playersIds
      engine.chooseTrumpColor(
        difficulty = difficulty,
        hand = state.core.hand,
        roundNumber = state.core.round,
        maxRounds = getMaxRound(players.size),
        turnOrder = players,
        myPid = playerId,
        scores = currentScores(state.core.scoreboard, state.core.playersIds),
        seed = nextSeed()
      )

  /** @inheritdoc */
  override protected def placeBidLogic(
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): PartialFunction[PlayerGameState, Option[Bid]] =
    case state @ GameState.Bidding(_, _, _) =>
      engine
        .placeBid(
          difficulty = difficulty,
          hand = state.core.hand,
          trump = state.core.trump,
          seatIndex = state.bids.size,
          bidsPlaced = state.bids.size,
          otherBidsSum = state.bids.total,
          oppBids = Nil,
          roundNumber = state.core.round,
          maxRounds = getMaxRound(state.core.playersIds.size),
          turnOrder = state.core.playersIds,
          myPid = playerId,
          scores = currentScores(state.core.scoreboard, state.core.playersIds),
          seed = nextSeed()
        )
        .flatMap: bid =>
          bid.validateBid(state.core.round, state.bids, state.core.playersIds.size) match
            case Right(_) => Some(bid)
            case Left(_) =>
              engine
                .adjustBid(
                  difficulty = difficulty,
                  hand = state.core.hand,
                  trump = state.core.trump,
                  seatIndex = state.bids.size,
                  bidsPlaced = state.bids.size,
                  otherBidsSum = state.bids.total,
                  oppBids = Nil,
                  rejectedBid = bid,
                  roundNumber = state.core.round,
                  maxRounds = getMaxRound(state.core.playersIds.size),
                  turnOrder = state.core.playersIds,
                  myPid = playerId,
                  scores = currentScores(state.core.scoreboard, state.core.playersIds),
                  seed = nextSeed()
                )
                .filter(
                  _.validateBid(state.core.round, state.bids, state.core.playersIds.size).isRight
                )

  /** @inheritdoc */
  override protected def bestCardLogic(
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): PartialFunction[PlayerGameState, Option[Card]] =
    case state @ GameState.Playing(_, _, _, _, _, _) =>
      val hand = state.core.hand
      val legal = hand.legalCards(state.table)
      if legal.size == 1 then legal.headOption
      else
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

        engine
          .bestCard(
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
            scores = currentScores(state.core.scoreboard, state.core.playersIds),
            seed = nextSeed()
          )
          .filter(legal.contains)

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
