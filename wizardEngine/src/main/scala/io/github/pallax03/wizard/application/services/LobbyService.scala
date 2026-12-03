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
 * Application service orchestrating lobby lifecycle, membership, configuration,
 * and multi-port game session coordination.
 */
class LobbyService(
    lobbyStatePort: LobbyStatePort,
    gameEngine: GameQueryPort & GameLifecyclePort
)(using ExecutionContext):

  def addPlayer(
      lobbyId: LobbyId,
      name: String,
      difficulty: Option[BotsDifficulty],
      secret: Option[String]
  ): Future[Either[LobbyError, Player]] =
    val actualSecret = difficulty match
      case Some(_) => None
      case None    => Some(secret.getOrElse(java.util.UUID.randomUUID().toString))

    lobbyStatePort.upsertLobby[Player](lobbyId): optLobby =>
      optLobby
        .getOrElse(Lobby.empty(lobbyId))
        .addPlayer(name, difficulty, actualSecret)
        .map((p, l) => (p, l, Some(SystemEvent.joined(p.id))))

  def getLobby(lobbyId: LobbyId): Future[Either[LobbyError, Lobby]] =
    lobbyStatePort.getLobby(lobbyId)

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

  def pauseGame(lobbyId: LobbyId, secret: String): Future[Either[LobbyError, Unit]] =
    lobbyStatePort.updateAuthLobby[Unit](lobbyId, secret): (player, lobby) =>
      lobby.pause.map(newLobby => ((), newLobby, Some(SystemEvent.paused(player.id))))

  def updateConfiguration(
      lobbyId: LobbyId,
      secret: String,
      config: GameConfiguration
  ): Future[Either[LobbyError, GameConfiguration]] =
    lobbyStatePort.updateAuthLobby[GameConfiguration](lobbyId, secret): (player, lobby) =>
      lobby
        .updateConfiguration(config)
        .map(newLobby => (config, newLobby, Some(SystemEvent.configUpdated(player.id))))

  def updateBotTone(
      lobbyId: LobbyId,
      secret: String,
      botId: PlayerId,
      tone: BotTone
  ): Future[Either[LobbyError, Player]] =
    lobbyStatePort.updateAuthLobby[Player](lobbyId, secret): (caller, lobby) =>
      lobby.updateBotTone(botId, tone).map { (oldTone, updatedBot, updatedLobby) =>
        val event =
          if oldTone != tone then
            Some(SystemEvent.botToneChanged(botId, oldTone, tone, caller.id))
          else None
        (updatedBot, updatedLobby, event)
      }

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
