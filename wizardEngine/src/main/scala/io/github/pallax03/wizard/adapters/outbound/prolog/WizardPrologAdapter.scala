package io.github.pallax03.wizard.adapters.outbound.prolog

import scala.util.Random

import io.github.pallax03.wizard.application.ports.outbound.AIPort
import io.github.pallax03.wizard.domain.lobby.BotsDifficulty
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.basic.bidding.Bid
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.core.state.{GameState, PlayerCoreState}

/**
 * AI adapter connecting the [[AIPort]] contract to the modular Prolog knowledge base.
 *
 * Translates domain game states into Prolog query objects and delegates to [[WizardPrologEngine]];
 * phase verification, Hook Rule recovery, and legality filtering are enforced by
 * [[io.github.pallax03.wizard.application.services.AIService]].
 *
 * @param seedSupplier Deterministic or random seed generator for controlled stochasticity.
 */
class WizardPrologAdapter(
    engine: WizardPrologEngine = WizardPrologEngine(),
    seedSupplier: () => Int = () => Random.nextInt()
) extends AIPort:

  /** @inheritdoc */
  override def chooseTrump(
      state: GameState.ChoosingTrump[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Card.Color] =
    engine.chooseTrumpColor(
      difficulty = difficulty,
      hand = state.core.hand,
      ctx = PrologGameContext.from(state.core, playerId),
      seed = nextSeed()
    )

  /** @inheritdoc */
  override def computeBid(
      state: GameState.Bidding[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Bid] =
    engine.placeBid(
      difficulty = difficulty,
      bidQuery = BidQuery.from(state),
      ctx = PrologGameContext.from(state.core, playerId),
      seed = nextSeed()
    )

  /** @inheritdoc */
  override def adjustBid(
      state: GameState.Bidding[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty,
      rejectedBid: Bid
  ): Option[Bid] =
    engine.adjustBid(
      difficulty = difficulty,
      bidQuery = BidQuery.from(state),
      ctx = PrologGameContext.from(state.core, playerId),
      rejectedBid = rejectedBid,
      seed = nextSeed()
    )

  /** @inheritdoc */
  override def computeCard(
      state: GameState.Playing[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Card] =
    engine.bestCard(
      difficulty = difficulty,
      playQuery = PlayQuery.from(state, playerId),
      ctx = PrologGameContext.from(state.core, playerId),
      seed = nextSeed()
    )

  private def nextSeed(): Int = seedSupplier() & Int.MaxValue
