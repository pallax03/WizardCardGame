package io.github.pallax03.wizard.application.services

import scala.concurrent.{ExecutionContext, Future}

import cats.data.EitherT
import cats.implicits.*

import io.github.pallax03.wizard.application.ports.inbound.{GameLifecyclePort, GameQueryPort}
import io.github.pallax03.wizard.application.ports.outbound.LobbyStatePort
import io.github.pallax03.wizard.domain.lobby.*
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.core.AbortedGameException
import io.github.pallax03.wizard.domain.model.core.state.PlayerGameState

/**
 * Application service orchestrating multi-port lobby flows (game reconciliation,
 * start/resume, return-to-lobby, and empty-lobby cleanup).
 */
class LobbyService(
    lobbyStatePort: LobbyStatePort,
    gameEngine: GameQueryPort & GameLifecyclePort
)(using ExecutionContext):

  def getPlayerGame(lobbyId: LobbyId, secret: String): Future[Either[LobbyError, PlayerGameState]] =
    (for
      (player, lobby) <- EitherT(lobbyStatePort.getAuthLobby(lobbyId, secret))
      _ <- EitherT.fromEither[Future](lobby.ensureGameActive)
      state <- EitherT(
        gameEngine
          .getState(lobbyId, player.id)
          .map(_.toRight(Future.successful(Left(LobbyError.GameNotFound))))
          .recover { case age: AbortedGameException => Left(Future.failed(age)) }
          .flatMap {
            case Right(gameState) => Future.successful(Right(gameState))
            case Left(outcome) =>
              lobbyStatePort
                .updateLobby(lobbyId)(l => Right(((), l.resetToWaiting, None))) >> outcome
          }
      )
    yield state).value

  def startOrResumeGame(lobbyId: LobbyId, secret: String): Future[Either[LobbyError, Unit]] =
    EitherT(lobbyStatePort.updateAuthLobby[Lobby](lobbyId, secret) { (player, lobby) =>
      lobby.start.map { newLobby =>
        val event =
          if lobby.status == LobbyStatus.PAUSED then Some(SystemEvent.resumed(player.id))
          else None
        (lobby, newLobby, event)
      }
    }).flatMap { oldLobby =>
      EitherT.right[LobbyError](
        if oldLobby.status == LobbyStatus.WAITING then
          gameEngine.startGame(lobbyId, oldLobby.players.map(_.id))
        else gameEngine.resumeGame(lobbyId)
      )
    }.value

  def returnToLobby(lobbyId: LobbyId, secret: String): Future[Either[LobbyError, Unit]] =
    EitherT(lobbyStatePort.updateAuthLobby[Unit](lobbyId, secret) { (_, lobby) =>
      lobby.returnToLobby.map(newLobby => ((), newLobby, None))
    }).flatMap { _ =>
      EitherT.right[LobbyError](gameEngine.deleteGame(lobbyId))
    }.value

  def removePlayer(
      lobbyId: LobbyId,
      secret: String,
      playerId: PlayerId
  ): Future[Either[LobbyError, Unit]] =
    EitherT(lobbyStatePort.updateAuthLobby[Boolean](lobbyId, secret) { (_, lobby) =>
      lobby
        .removePlayer(playerId)
        .map(newLobby => (newLobby.hasNoHumans, newLobby, Some(SystemEvent.left(playerId))))
    }).flatMap { emptyLobby =>
      if emptyLobby then EitherT(lobbyStatePort.deleteLobby(lobbyId))
      else EitherT.rightT[Future, LobbyError](())
    }.value
