package io.github.pallax03.wizard.engine.adapters.prolog

import io.github.pallax03.wizard.engine.adapters.prolog.WizardPrologEngine
import io.github.pallax03.wizard.engine.lobby.BotsDifficulty
import io.github.pallax03.wizard.engine.model.basic.PlayerId
import io.github.pallax03.wizard.engine.model.basic.bidding.{Bid, Bids}
import io.github.pallax03.wizard.engine.model.basic.cards.Card
import io.github.pallax03.wizard.engine.model.basic.gameplay.Table
import io.github.pallax03.wizard.engine.model.core.state.{GameState, PlayerGameState}
import io.github.pallax03.wizard.engine.model.rules.BiddingRules.*
import io.github.pallax03.wizard.engine.model.rules.TableRules.*
import io.github.pallax03.wizard.engine.ports.{AIPort, InboundPort}

/**
 * AI adapter connecting the [[io.github.pallax03.wizard.engine.ports.AIPort]] contract to the Prolog knowledge base.
 *
 * Implements a defensive safety pipeline over raw Prolog responses:
 *  1. Phase Verification: Ensures queries only execute within matching [[PlayerGameState]] phases.
 *  2. Hook Rule Compliance: If Prolog's initial bid violates dealer constraints ([[BiddingRules.validateBid]]),
 *     queries `adjustBid` to guarantee a rule-compliant bid.
 *  3. Move Legality Filtering: Filters Prolog card recommendations against [[Hand.legalCards]] to
 *     prevent illegal table plays.
 */
class WizardPrologAdapter(
    inboundPort: InboundPort,
    engine: WizardPrologEngine = WizardPrologEngine()
) extends AIPort(inboundPort):

  /** @inheritdoc */
  override protected def resolveTrumpColorLogic(
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): PartialFunction[PlayerGameState, Option[Card.Color]] =
    case state @ GameState.ChoosingTrump(_) =>
      difficulty match
        case BotsDifficulty.Dumb => engine.basicChooseTrumpColor(state.core.hand)
        case _                   => engine.chooseTrumpColor(state.core.hand)

  /** @inheritdoc */
  override protected def placeBidLogic(
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): PartialFunction[PlayerGameState, Option[Bid]] =
    case state @ GameState.Bidding(_, _, _) =>
      val hand = state.core.hand
      val (round, bids, players) = (state.core.round, state.bids, state.core.playersIds.size)
      val (bidsPlaced, otherBidsSum) = (bids.size, bids.total)
      val rawBid = difficulty match
        case BotsDifficulty.Dumb =>
          engine.basicPlaceBid(hand, state.core.trump, players, bidsPlaced, otherBidsSum)
        case BotsDifficulty.Hard => engine.placeBid(hand, state.core.trump)
        case BotsDifficulty.Impossible =>
          engine.placeBid(hand, state.core.trump, players, bidsPlaced, otherBidsSum)
      rawBid.flatMap: bid =>
        bid.validateBid(round, bids, players) match
          case Left(_) =>
            val adjusted = difficulty match
              case BotsDifficulty.Dumb => engine.basicAdjustBid(hand, bid)
              case BotsDifficulty.Hard => engine.adjustBid(hand, bid, state.core.trump)
              case BotsDifficulty.Impossible =>
                engine.adjustBid(hand, bid, state.core.trump, players, bidsPlaced, otherBidsSum)
            adjusted.filter(_.validateBid(round, bids, players).isRight)
          case Right(_) => Option(bid)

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
        val tableCards = state.table.playedCards
        val remainingPlayers = (state.core.playersIds.size - tableCards.size - 1).max(0)
        val tableOverbid = state.bids.total - state.core.round
        val winningCard = state.table.evaluateTrick(state.core.trump)
        val chosen = difficulty match
          case BotsDifficulty.Dumb =>
            engine.basicBestCard(
              hand = hand,
              winningCard = winningCard,
              followingColor = state.table.followingColor,
              trump = state.core.trump,
              playerBid = state.bids(playerId),
              playerTrick = state.tricksWon(playerId)
            )
          case BotsDifficulty.Hard =>
            engine.bestPlayableCard(
              hand = hand,
              winningCard = winningCard,
              followingColor = state.table.followingColor,
              trump = state.core.trump,
              playerBid = state.bids(playerId),
              playerTrick = state.tricksWon(playerId)
            )
          case BotsDifficulty.Impossible =>
            val players = state.core.playersIds
            val idx = players.indexOf(playerId)
            val rotated = players.drop(idx + 1) ++ players.take(idx)
            val neededOf: PlayerId => Int = pid => (state.bids(pid) - state.tricksWon(pid)).max(0)
            val allOpps = rotated.map(pid => pid -> neededOf(pid))
            val remainingOpps = allOpps.take(remainingPlayers)
            engine.bestImpossibleCard(
              hand = hand,
              tableCards = tableCards,
              trickHistory = state.trickHistory,
              trumpCard = state.core.trump.card,
              winningCard = winningCard,
              followingColor = state.table.followingColor,
              trump = state.core.trump,
              playerBid = state.bids(playerId),
              playerTrick = state.tricksWon(playerId),
              remainingOpps = remainingOpps,
              allOpps = allOpps,
              tableOverbid = tableOverbid
            )
        chosen.filter(legal.contains)
