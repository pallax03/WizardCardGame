package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.Future

import io.vertx.redis.client.{Command, Redis, Request}

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.adapters.outbound.redis.RedisUtil
import io.github.pallax03.wizard.application.ports.outbound.{GameEventPort, GameRecoveryPort}
import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.core.state.{
  GameState,
  ServerCoreState,
  ServerGameState
}
import io.github.pallax03.wizard.domain.model.core.{GameEngine, GameException}
import io.github.pallax03.wizard.domain.model.events.LifecycleEvent
import io.github.pallax03.wizard.presentation.domain.model.core.state.GameStateCodecs.given
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*
import io.github.pallax03.wizard.util.FutureSyntax.*
import io.github.pallax03.wizard.util.{LogContext, WizardLogger}

/**
 * Redis adapter for [[io.github.pallax03.wizard.application.ports.outbound.GameRecoveryPort]].
 *
 * Implements checkpoint-based fault recovery:
 *  - Checkpoint Rollback: Retrieves `game:checkpoint:<lobbyId>` saved at the beginning of the round.
 *    If present and valid, invokes [[GameEngine.recoverRound]], writes the reconstructed state to Redis,
 *    and broadcasts [[LifecycleEvent.StateRecovered]] to allow gameplay to resume.
 *  - Unrecoverable Abort: If checkpoints are absent, unparseable, or already ended, purges
 *    all Redis game keys and broadcasts [[LifecycleEvent.GameCancelled]], returning `false`.
 */
class RedisGameRecoveryAdapter(
    private val redisClient: Redis,
    private val outboundPort: GameEventPort
) extends GameRecoveryPort:

  override def attemptRecovery(lobbyId: LobbyId, exception: GameException): Future[Boolean] =
    given LogContext = LogContext(lobbyId)
    WizardLogger.error(s"Attempting game recovery due to GameException: ${exception.getMessage}")

    val processCheckpoint = redisClient
      .send(Request.cmd(Command.GET).arg(ChannelsKeys.gameCheckpoint(lobbyId)))
      .asScala
      .map(Option(_).map(_.toString))
      .flatMap:
        case Some(json) =>
          json.decodeAs[ServerGameState] match
            case Right(GameState.ChoosingTrump(core)) =>
              recoverCheckpointWithNewRound(lobbyId, core)
            case Right(GameState.Bidding(core, _, _)) =>
              recoverCheckpointWithNewRound(lobbyId, core)
            case Right(GameState.Playing(core, _, _, _, _, _)) =>
              recoverCheckpointWithNewRound(lobbyId, core)

            case Right(GameState.Ended(_, _)) =>
              WizardLogger.warn("Checkpoint contains ended game. Aborting.")
              abortGame(lobbyId, exception)

            case Left(_) =>
              WizardLogger.warn("Checkpoint corrupted. Aborting.")
              abortGame(lobbyId, exception)

        case None =>
          WizardLogger.warn("Checkpoint missing. Aborting game.")
          abortGame(lobbyId, exception)

    processCheckpoint.recoverWith { case e =>
      WizardLogger.error(s"Failed during recovery process: ${e.getMessage}")
      abortGame(lobbyId, exception)
    }

  private def recoverCheckpointWithNewRound(
      lobbyId: LobbyId,
      core: ServerCoreState
  ): Future[Boolean] =
    given LogContext = LogContext(lobbyId)
    WizardLogger.info("Restoring checkpoint")
    val deleteCheckpoint = Request.cmd(Command.DEL).arg(ChannelsKeys.gameCheckpoint(lobbyId))
    val engine = GameEngine.recoverRound(core)
    val saveRecovered = RedisUtil.setWithDefaultTTL(ChannelsKeys.game(lobbyId), engine.state.toJson)
    for
      _ <- redisClient.send(deleteCheckpoint).asScala
      _ = WizardLogger.info("Removing checkpoint")
      _ <- redisClient.send(saveRecovered).asScala
      _ <- outboundPort.publish(lobbyId, LifecycleEvent.StateRecovered +: engine.events*)
    yield true

  private def abortGame(
      lobbyId: LobbyId,
      exception: GameException
  ): Future[Boolean] =
    redisClient
      .send(
        Request
          .cmd(Command.DEL)
          .arg(ChannelsKeys.game(lobbyId))
          .arg(ChannelsKeys.gameCheckpoint(lobbyId))
      )
      .asScala
      .flatMap: _ =>
        outboundPort
          .publish(lobbyId, LifecycleEvent.GameCancelled(Option(exception.getMessage)))
          .map(_ => false)
