package io.github.pallax03.wizard.application.services.bot.strategy

import scala.concurrent.{ExecutionContext, Future}

import cats.data.OptionT

import io.github.pallax03.wizard.application.ports.inbound.GameEnginePort
import io.github.pallax03.wizard.application.ports.outbound.AIPort
import io.github.pallax03.wizard.domain.lobby.{BotsDifficulty, LobbyId}
import io.github.pallax03.wizard.domain.model.basic.bidding.Bid
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.core.GameAction
import io.github.pallax03.wizard.domain.model.events.InvitationEvent
import io.github.pallax03.wizard.domain.model.rules.FallbackStrategy

/**
 * Strategy interface abstracting decision-making algorithms for automated bot players.
 *
 * Implements a template method in [[resolveInvitation]]: delegates individual move selections
 * (`chooseCard`, `chooseBid`, `chooseTrump`) to concrete difficulty strategies and automatically
 * falls back to [[FallbackStrategy]] using [[GameEnginePort]] state if the strategy computation fails.
 */
trait BotStrategy(inboundPort: GameEnginePort):
  protected def chooseCard(lobbyId: LobbyId, event: InvitationEvent.WaitingForCard): Future[Card]
  protected def chooseBid(lobbyId: LobbyId, event: InvitationEvent.WaitingForBid): Future[Bid]
  protected def chooseTrump(
      lobbyId: LobbyId,
      event: InvitationEvent.WaitingForTrump
  ): Future[Card.Color]

  final def resolveInvitation(lobbyId: LobbyId, invitation: InvitationEvent)(using
      ExecutionContext
  ): Future[GameAction] =
    val actionFuture = invitation match
      case e: InvitationEvent.WaitingForCard =>
        chooseCard(lobbyId, e).map(GameAction.PlayCard(e.destinationId, _))
      case e: InvitationEvent.WaitingForBid =>
        chooseBid(lobbyId, e).map(GameAction.PlaceBid(e.destinationId, _))
      case e: InvitationEvent.WaitingForTrump =>
        chooseTrump(lobbyId, e).map(GameAction.ResolveTrumpColor(e.destinationId, _))

    actionFuture.recoverWith: _ =>
      OptionT(inboundPort.getState(lobbyId, invitation.destinationId))
        .subflatMap(FallbackStrategy.fallbackMove(_, invitation.destinationId))
        .getOrElseF(Future.failed(new IllegalStateException(s"No fallback move for $invitation")))

object BotStrategy:
  def apply(difficulty: BotsDifficulty, port: AIPort): BotStrategy =
    new PrologBotStrategy(port, difficulty)
