package io.github.pallax03.wizard.application.services

import scala.concurrent.{ExecutionContext, Future}

import cats.data.OptionT

import io.github.pallax03.wizard.application.ports.inbound.GameQueryPort
import io.github.pallax03.wizard.application.ports.outbound.AIPort
import io.github.pallax03.wizard.domain.lobby.{BotsDifficulty, LobbyId}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.basic.bidding.Bid
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.core.state.{
  GameState,
  PlayerCoreState,
  PlayerGameState
}
import io.github.pallax03.wizard.domain.model.core.{
  AbortedGameException,
  GameAction,
  GameException,
  RecoveredGameException
}
import io.github.pallax03.wizard.domain.model.events.InvitationEvent
import io.github.pallax03.wizard.domain.model.rules.BiddingRules.*
import io.github.pallax03.wizard.domain.model.rules.FallbackStrategy
import io.github.pallax03.wizard.domain.model.rules.TableRules.legalCards

/** Failure modes encountered during AI decision inference. */
enum AIError:
  case InvalidPhase(actualGameState: PlayerGameState)
  case GameNotFound
  case NoHintFound

/**
 * Pure application service orchestrating AI hint queries and bot move resolution.
 *
 * Enforces phase verification, Hook Rule compliance (`adjustBid`), single-legal-card
 * short-circuit, move legality filtering, and [[FallbackStrategy]] recovery.
 */
class AIService(aiPort: AIPort, gameEngine: GameQueryPort)(using ExecutionContext):

  private def onRunningPhase[T](lobbyId: LobbyId)(playerId: PlayerId)(
      phaseLogic: PartialFunction[PlayerGameState, T]
  ): Future[Either[AIError, T]] =
    gameEngine
      .getState(lobbyId, playerId)
      .map:
        case Some(state) =>
          phaseLogic
            .andThen(Right(_))
            .applyOrElse(
              state,
              _ => Left(AIError.InvalidPhase(state))
            )
        case None => Left(AIError.GameNotFound)
      .recover:
        case _: GameException | _: AbortedGameException | _: RecoveredGameException =>
          Left(AIError.NoHintFound)

  def resolvedTrumpColor(
      lobbyId: LobbyId,
      playerId: PlayerId,
      difficulty: BotsDifficulty = BotsDifficulty.Impossible
  ): Future[Either[AIError, Option[Card.Color]]] =
    onRunningPhase(lobbyId)(playerId):
      case state: GameState.ChoosingTrump[PlayerCoreState] =>
        aiPort.chooseTrump(state, playerId, difficulty)

  def placeBid(
      lobbyId: LobbyId,
      playerId: PlayerId,
      difficulty: BotsDifficulty = BotsDifficulty.Impossible
  ): Future[Either[AIError, Option[Bid]]] =
    onRunningPhase(lobbyId)(playerId):
      case state: GameState.Bidding[PlayerCoreState] =>
        val round = state.core.round
        val playersCount = state.core.playersIds.size
        aiPort
          .computeBid(state, playerId, difficulty)
          .flatMap: bid =>
            bid.validateBid(round, state.bids, playersCount) match
              case Right(_) => Some(bid)
              case Left(_) =>
                aiPort
                  .adjustBid(state, playerId, difficulty, bid)
                  .filter(_.validateBid(round, state.bids, playersCount).isRight)

  def bestCard(
      lobbyId: LobbyId,
      playerId: PlayerId,
      difficulty: BotsDifficulty = BotsDifficulty.Impossible
  ): Future[Either[AIError, Option[Card]]] =
    onRunningPhase(lobbyId)(playerId):
      case state: GameState.Playing[PlayerCoreState] =>
        val legal = state.core.hand.legalCards(state.table)
        if legal.size == 1 then legal.headOption
        else aiPort.computeCard(state, playerId, difficulty).filter(legal.contains)

  def resolveBotInvitation(
      lobbyId: LobbyId,
      invitation: InvitationEvent,
      difficulty: BotsDifficulty
  ): Future[GameAction] =
    val pid = invitation.destinationId
    val aiActionF = invitation match
      case _: InvitationEvent.WaitingForCard =>
        unwrap(bestCard(lobbyId, pid, difficulty)).map(GameAction.PlayCard(pid, _))
      case _: InvitationEvent.WaitingForBid =>
        unwrap(placeBid(lobbyId, pid, difficulty)).map(GameAction.PlaceBid(pid, _))
      case _: InvitationEvent.WaitingForTrump =>
        unwrap(resolvedTrumpColor(lobbyId, pid, difficulty))
          .map(GameAction.ResolveTrumpColor(pid, _))

    aiActionF.recoverWith: _ =>
      OptionT(gameEngine.getState(lobbyId, pid))
        .subflatMap(FallbackStrategy.fallbackMove(_, pid))
        .getOrElseF(Future.failed(new IllegalStateException(s"No fallback move for $invitation")))

  private def unwrap[T](f: Future[Either[AIError, Option[T]]]): Future[T] =
    f.flatMap:
      case Right(Some(v)) => Future.successful(v)
      case Right(None)    => Future.failed(new Exception("No AI move"))
      case Left(err)      => Future.failed(new Exception(err.toString))
