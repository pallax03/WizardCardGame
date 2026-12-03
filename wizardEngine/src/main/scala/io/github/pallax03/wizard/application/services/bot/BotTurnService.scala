package io.github.pallax03.wizard.adapters.inbound.bot

import scala.concurrent.{ExecutionContext, Future}
import scala.util.Random

import cats.data.OptionT
import cats.syntax.all.*

import io.github.pallax03.wizard.application.ports.inbound.GameEnginePort
import io.github.pallax03.wizard.application.ports.outbound.*
import io.github.pallax03.wizard.application.services.bot.strategy.BotStrategy
import io.github.pallax03.wizard.domain.lobby.{BotTask, LobbyId}
import io.github.pallax03.wizard.domain.model.core.GameAction
import io.github.pallax03.wizard.domain.model.events.InvitationEvent
import io.github.pallax03.wizard.util.WizardLogger

/**
 * Pure application service orchestrating distributed bot turn execution without Vert.x or Redis
 * dependencies.
 */
class BotTurnService(
    aiPort: AIPort,
    lobbyStatePort: LobbyStatePort,
    gameInboundPort: GameEnginePort,
    taskQueuePort: BotTaskQueuePort,
    scheduleDelay: Int => Future[Unit]
)(using ExecutionContext):

  import BotTurnService.*

  def init(): Future[Unit] =
    taskQueuePort
      .init()
      .recover: e =>
        WizardLogger.error(s"Group init failed: ${e.getMessage}")

  def poll(): Future[Unit] =
    taskQueuePort.poll(BATCH_SIZE).flatMap(_.traverse_(e => processTask(e.id, e.task)))

  def reclaim(): Future[Unit] =
    taskQueuePort
      .reclaim(CLAIM_IDLE_MS, BATCH_SIZE)
      .flatMap(_.traverse_(e => processTask(e.id, e.task)))

  def computeDelay(inv: InvitationEvent): Int = inv match
    case c: InvitationEvent.WaitingForCard if c.isTableEmpty =>
      DEFAULT_BOT_DELAY_MS + TRICK_RECAP_DELAY_MS
    case b: InvitationEvent.WaitingForBid if b.isFirstBid =>
      DEFAULT_BOT_DELAY_MS + TRICK_RECAP_DELAY_MS
    case _: InvitationEvent.WaitingForTrump =>
      DEFAULT_BOT_DELAY_MS + TRICK_RECAP_DELAY_MS
    case _ => DEFAULT_BOT_DELAY_MS

  def processTask(entryId: String, task: BotTask): Future[Unit] =
    task.invitation match
      case inv: InvitationEvent => dispatchBotInvitation(entryId, task.lobbyId, inv)
      case _                    => taskQueuePort.ack(entryId)

  private def dispatchBotInvitation(
      entryId: String,
      lobbyId: LobbyId,
      inv: InvitationEvent
  ): Future[Unit] =
    val actionOptF =
      (for
        lobby <- OptionT(lobbyStatePort.getLobby(lobbyId).map(_.toOption))
        player <- OptionT.fromOption[Future](lobby.players.find(_.id == inv.destinationId))
        diff <- OptionT.fromOption[Future](player.bot.map(_.difficulty))
        action <- OptionT.liftF(BotStrategy(diff, aiPort).resolveInvitation(lobbyId, inv))
      yield action).value

    actionOptF
      .flatMap:
        case Some(action) =>
          for
            _ <- scheduleDelay(computeDelay(inv))
            _ <- submitAndAck(lobbyId, inv, action, entryId)
          yield ()
        case None =>
          taskQueuePort.ack(entryId)
      .recoverWith: e =>
        WizardLogger.error(s"Strategy failed: ${e.getMessage}")
        taskQueuePort.ack(entryId)

  private def submitAndAck(
      lobbyId: LobbyId,
      inv: InvitationEvent,
      action: GameAction,
      entryId: String
  ): Future[Unit] =
    (for
      lobbyEither <- lobbyStatePort.getLobby(lobbyId)
      isBot = lobbyEither.toOption
        .flatMap(_.players.find(_.id == inv.destinationId))
        .exists(_.isBot)
      _ <-
        if isBot then submitWithFallback(lobbyId, inv, action)
        else Future.unit
    yield ()).transformWith(_ => taskQueuePort.ack(entryId))

  def submitWithFallback(
      lobbyId: LobbyId,
      inv: InvitationEvent,
      action: GameAction
  ): Future[Unit] =
    gameInboundPort
      .submitAction(lobbyId, action)
      .flatMap:
        case Right(_) => Future.unit
        case Left(err) =>
          WizardLogger.warn(s"Action failed for bot ${inv.destinationId} ($err). Forcing fallback.")
          gameInboundPort.forceFallbackAction(lobbyId, inv.destinationId)

object BotTurnService:
  private def DEFAULT_BOT_DELAY_MS: Int = Random.between(800, 2000)
  private val TRICK_RECAP_DELAY_MS: Int = 5000
  val POLL_INTERVAL_MS: Long = 500L
  val CLAIM_CHECK_INTERVAL_MS: Long = 10_000L
  private val CLAIM_IDLE_MS: Long = 15_000L
  private val BATCH_SIZE: Int = 10
