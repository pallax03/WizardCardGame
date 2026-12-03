package io.github.pallax03.wizard.adapters.outbound.prolog

import java.util.concurrent.atomic.AtomicInteger

import io.github.pallax03.wizard.application.ports.inbound.GameEnginePort
import io.github.pallax03.wizard.domain.lobby.BotsDifficulty
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.basic.bidding.Bid
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.core.state.{GameState, PlayerCoreState}

/** [[WizardPrologAdapter]] decorator tracking total AI decisions and fallback (`None`) occurrences. */
final class TrackingPrologAdapter(
    inboundPort: GameEnginePort,
    engine: WizardPrologEngine = WizardPrologEngine()
) extends WizardPrologAdapter(inboundPort, engine):
  private val _decisions = AtomicInteger(0)
  private val _fallbacks = AtomicInteger(0)

  def decisions: Int = _decisions.get()
  def fallbacks: Int = _fallbacks.get()

  private def track[A](res: Option[A]): Option[A] =
    _decisions.incrementAndGet()
    if res.isEmpty then (_fallbacks.incrementAndGet(): Unit)
    res

  override protected def chooseTrump(
      state: GameState.ChoosingTrump[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Card.Color] =
    track(super.chooseTrump(state, playerId, difficulty))

  override protected def computeBid(
      state: GameState.Bidding[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Bid] =
    track(super.computeBid(state, playerId, difficulty))

  override protected def computeCard(
      state: GameState.Playing[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Card] =
    track(super.computeCard(state, playerId, difficulty))
