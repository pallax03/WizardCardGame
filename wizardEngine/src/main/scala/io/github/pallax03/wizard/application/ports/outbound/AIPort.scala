package io.github.pallax03.wizard.application.ports.outbound

import io.github.pallax03.wizard.domain.lobby.BotsDifficulty
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.basic.bidding.Bid
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.core.state.{GameState, PlayerCoreState}

/**
 * Pure synchronous outbound port for AI decision-making on an already-loaded [[GameState]].
 */
trait AIPort:

  def chooseTrump(
      state: GameState.ChoosingTrump[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Card.Color]

  def computeBid(
      state: GameState.Bidding[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Bid]

  def adjustBid(
      state: GameState.Bidding[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty,
      rejectedBid: Bid
  ): Option[Bid] = None

  def computeCard(
      state: GameState.Playing[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Card]
