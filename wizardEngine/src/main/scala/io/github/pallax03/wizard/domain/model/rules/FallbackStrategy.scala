package io.github.pallax03.wizard.domain.model.rules

import scala.util.Random

import cats.syntax.all.*

import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.core.GameAction
import io.github.pallax03.wizard.domain.model.core.state.{GameState, PlayerGameState}
import io.github.pallax03.wizard.domain.model.rules.BiddingRules.notValidBid
import io.github.pallax03.wizard.domain.model.rules.TableRules.legalCards

/** Minimal legal fallback strategy for emergency AI recovery and AFK turn timeouts. */
object FallbackStrategy:

  /** Generates a legal [[GameAction]] for `playerId` when it is their turn in `state`. */
  def fallbackMove(state: PlayerGameState, playerId: PlayerId)(using
      rng: Random = Random
  ): Option[GameAction] = state match
    case GameState.ChoosingTrump(core) if core.dealerId == playerId =>
      val colors = Card.Color.values
      GameAction.ResolveTrumpColor(playerId, colors(rng.nextInt(colors.length))).some

    case GameState.Bidding(core, bids, turn) if turn == playerId =>
      val forbidden = bids.notValidBid(core.round, core.playersIds.size)
      val maxBid = ((core.round / 2) + 1).min(core.round)
      val validBids = (0 to maxBid).filterNot(forbidden.contains)
      GameAction.PlaceBid(playerId, validBids(rng.nextInt(validBids.size))).some

    case GameState.Playing(core, _, table, turn, _, _) if turn == playerId =>
      core.hand.legalCards(table).headOption.map(GameAction.PlayCard(playerId, _))

    case _ => none
