package io.github.pallax03.wizard.application.services

import scala.concurrent.{ExecutionContext, Future}

import io.github.pallax03.wizard.application.ports.inbound.GameEnginePort
import io.github.pallax03.wizard.application.ports.outbound.{
  GameEventPort,
  GameStateRepository,
  TurnTimerPort
}
import io.github.pallax03.wizard.domain.lobby.{GameConfiguration, LobbyId}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.core.*
import io.github.pallax03.wizard.domain.model.core.state.*
import io.github.pallax03.wizard.domain.model.events.{LifecycleEvent, ProgressEvent}
import io.github.pallax03.wizard.domain.model.rules.FallbackStrategy
import io.github.pallax03.wizard.util.{LogContext, WizardLogger}

/**
 * Pure application service implementing [[GameEnginePort]] with optimistic CAS updates,
 * round checkpointing, and fault recovery.
 */
class GameEngineService(
    stateRepo: GameStateRepository,
    gameEvents: GameEventPort,
    turnTimerPort: TurnTimerPort,
    fallbackMove: (PlayerGameState, PlayerId) => Option[GameAction] = (state, pid) =>
      FallbackStrategy.fallbackMove(state, pid)
)(using ExecutionContext)
    extends GameEnginePort:

  private def withRecovery[T](lobbyId: LobbyId)(action: => Future[T]): Future[T] =
    action.recoverWith:
      case ge: GameException =>
        attemptRecovery(lobbyId, ge).flatMap: recovered =>
          Future.failed(
            if recovered then RecoveredGameException(ge) else AbortedGameException(ge)
          )

  private def attemptRecovery(lobbyId: LobbyId, exception: GameException): Future[Boolean] =
    given LogContext = LogContext(lobbyId)
    WizardLogger.error(s"Attempting game recovery due to GameException: ${exception.getMessage}")

    stateRepo
      .getCheckpoint(lobbyId)
      .flatMap:
        case Some(GameState.ChoosingTrump(core)) =>
          recoverCheckpointWithNewRound(lobbyId, core)
        case Some(GameState.Bidding(core, _, _)) =>
          recoverCheckpointWithNewRound(lobbyId, core)
        case Some(GameState.Playing(core, _, _, _, _, _)) =>
          recoverCheckpointWithNewRound(lobbyId, core)
        case Some(GameState.Ended(_, _)) =>
          WizardLogger.warn("Checkpoint contains ended game. Aborting.")
          abortGame(lobbyId, exception)
        case None =>
          WizardLogger.warn("Checkpoint missing. Aborting game.")
          abortGame(lobbyId, exception)
      .recoverWith: e =>
        WizardLogger.error(s"Failed during recovery process: ${e.getMessage}")
        abortGame(lobbyId, exception)

  private def recoverCheckpointWithNewRound(
      lobbyId: LobbyId,
      core: ServerCoreState
  ): Future[Boolean] =
    given LogContext = LogContext(lobbyId)
    WizardLogger.info("Restoring checkpoint")
    val engine = GameEngine.recoverRound(core)
    for
      _ <- stateRepo.deleteCheckpoint(lobbyId)
      _ = WizardLogger.info("Removing checkpoint")
      _ <- stateRepo.save(lobbyId, engine.state)
      _ <- gameEvents.publish(lobbyId, LifecycleEvent.StateRecovered +: engine.events*)
    yield true

  private def abortGame(lobbyId: LobbyId, exception: GameException): Future[Boolean] =
    for
      _ <- stateRepo.delete(lobbyId)
      _ <- stateRepo.deleteCheckpoint(lobbyId)
      _ <- gameEvents.publish(lobbyId, LifecycleEvent.GameCancelled(Option(exception.getMessage)))
    yield false

  private def commitSideEffects(
      lobbyId: LobbyId,
      playerId: PlayerId,
      newState: GameEngine
  ): Future[Unit] =
    val checkpointF = newState.state match
      case _: GameState.Ended => stateRepo.deleteCheckpoint(lobbyId)
      case _ if newState.hasEvent[ProgressEvent.RoundScored] =>
        stateRepo.saveCheckpoint(lobbyId, newState.state)
      case _ => Future.unit

    for
      _ <- turnTimerPort.clearTurnTimer(lobbyId, playerId)
      _ <- checkpointF
      _ <- gameEvents.publish(lobbyId, newState.events*)
    yield ()

  private def applyWithCas[A](
      lobbyId: LobbyId,
      onMissing: => Future[A],
      onExhausted: => Future[A]
  )(
      compute: ServerGameState => Future[Either[A, (GameEngine, PlayerId, A)]]
  ): Future[A] =
    stateRepo.updateWithCas(lobbyId, onMissing, onExhausted): state =>
      compute(state).map(
        _.map((newState, pid, result) =>
          (newState.state, result, () => commitSideEffects(lobbyId, pid, newState))
        )
      )

  override def getState(lobbyId: LobbyId, playerId: PlayerId): Future[Option[PlayerGameState]] =
    withRecovery(lobbyId):
      stateRepo.get(lobbyId).map(_.map(PlayerGameState.from(_, playerId)))

  override def startGame(
      lobbyId: LobbyId,
      players: List[PlayerId],
      config: GameConfiguration
  ): Future[Unit] =
    val initialState = GameEngine.initializeGame(players)
    stateRepo
      .save(lobbyId, initialState.state)
      .flatMap(_ => gameEvents.publish(lobbyId, initialState.events*))

  override def resumeGame(lobbyId: LobbyId): Future[Unit] =
    withRecovery(lobbyId):
      stateRepo
        .get(lobbyId)
        .flatMap:
          case Some(state) =>
            val invitations =
              state.playersIds.flatMap(id => PlayerGameState.from(state, id).pendingInvitation(id))
            gameEvents.publish(
              lobbyId,
              LifecycleEvent.GameResumed(state.playersIds) +: invitations*
            )
          case None =>
            Future.failed(GameException.CorruptedState("Game state missing on resume"))

  override def deleteGame(lobbyId: LobbyId): Future[Unit] =
    for
      _ <- stateRepo.delete(lobbyId)
      _ <- stateRepo.deleteCheckpoint(lobbyId)
      _ <- gameEvents.publish(lobbyId, LifecycleEvent.GameCancelled(None))
    yield ()

  override def submitAction(
      lobbyId: LobbyId,
      action: GameAction
  ): Future[Either[GameActionError, Unit]] =
    withRecovery(lobbyId):
      applyWithCas(
        lobbyId,
        onMissing = Future.successful(Right(())),
        onExhausted = Future.failed(GameException.CorruptedState("CAS conflict limit exceeded"))
      ): state =>
        Future.successful:
          GameEngine.processAction(state, action) match
            case Left(err)       => Left(Left(err))
            case Right(newState) => Right((newState, action.playerId, Right(())))

  override def forceFallbackAction(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    withRecovery(lobbyId):
      applyWithCas(lobbyId, onMissing = Future.unit, onExhausted = Future.unit): state =>
        fallbackMove(PlayerGameState.from(state, playerId), playerId) match
          case None => Future.successful(Left(()))
          case Some(action) =>
            GameEngine.processAction(state, action) match
              case Left(_: GameActionError.NotYourTurn | _: GameActionError.InvalidAction) =>
                Future.successful(Left(()))
              case Left(err) =>
                Future.failed(GameException.CorruptedState(s"Fallback failed: $err"))
              case Right(newState) =>
                Future.successful(Right((newState, action.playerId, ())))
