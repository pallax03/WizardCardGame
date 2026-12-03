package io.github.pallax03.wizard.application.services

import scala.concurrent.{ExecutionContext, Future}

import cats.syntax.all.*

import io.github.pallax03.wizard.application.ports.outbound.{
  BotTaskQueuePort,
  GameEventPort,
  LobbyStatePort,
  PubSubPort,
  TurnTimerPort
}
import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.events.{
  InvitationEvent,
  LifecycleEvent,
  WizardEvent
}

/**
 * Pure application service implementing [[GameEventPort]] without Redis or serialization details.
 *
 * Executes a strict sequential 4-stage pipeline for each outgoing [[WizardEvent]]:
 *  1. Client Streaming: Publishes the event via [[PubSubPort.publishGameEvent]].
 *  2. Bot Delegation: If an [[InvitationEvent]] targets an AI bot seat, enqueues a task via [[BotTaskQueuePort.enqueue]].
 *  3. Turn Timer Trigger: Notifies [[TurnTimerPort.notifyTurn]] to arm the player's turn deadline.
 *  4. Lobby Lifecycle Sync: Updates [[io.github.pallax03.wizard.domain.lobby.LobbyStatus]] on game end or cancellation.
 */
class GameEventDispatcher(
    pubSubPort: PubSubPort,
    lobbyStatePort: LobbyStatePort,
    botTaskQueuePort: BotTaskQueuePort,
    turnTimerPort: TurnTimerPort
)(using ExecutionContext)
    extends GameEventPort:

  override def publish(lobbyId: LobbyId, events: WizardEvent*): Future[Unit] =
    events.toList.foldLeft(Future.unit): (acc, ev) =>
      acc.flatMap: _ =>
        for
          _ <- pubSubPort.publishGameEvent(lobbyId, ev)
          _ <- maybeDispatchBotTask(lobbyId, ev)
          _ <- maybeStartTurnTimer(lobbyId, ev)
          _ <- maybeUpdateLobbyStatus(lobbyId, ev)
        yield ()

  private def maybeDispatchBotTask(lobbyId: LobbyId, ev: WizardEvent): Future[Unit] =
    ev match
      case inv: InvitationEvent =>
        lobbyStatePort
          .getLobby(lobbyId)
          .flatMap:
            case Right(lobby) if lobby.players.exists(p => p.id == inv.destinationId && p.isBot) =>
              botTaskQueuePort.enqueue(lobbyId, inv)
            case _ => Future.unit
      case _ => Future.unit

  private def maybeStartTurnTimer(lobbyId: LobbyId, ev: WizardEvent): Future[Unit] =
    ev match
      case inv: InvitationEvent => turnTimerPort.notifyTurn(lobbyId, inv.destinationId)
      case _                    => Future.unit

  private def maybeUpdateLobbyStatus(lobbyId: LobbyId, ev: WizardEvent): Future[Unit] =
    ev match
      case _: LifecycleEvent.GameEnded =>
        lobbyStatePort
          .updateLobby[Unit](lobbyId)(lobby => Right(((), lobby.finish, None)))
          .void
      case _: LifecycleEvent.GameCancelled =>
        lobbyStatePort
          .updateLobby[Unit](lobbyId)(lobby => Right(((), lobby.resetToWaiting, None)))
          .void
      case _ => Future.unit
