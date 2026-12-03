package io.github.pallax03.wizard.application.services.timer

import scala.concurrent.{ExecutionContext, Future}

import cats.syntax.all.*

import io.github.pallax03.wizard.application.ports.inbound.{GameCommandPort, GameLifecyclePort}
import io.github.pallax03.wizard.application.ports.outbound.{LobbyStatePort, TurnTimerPort}
import io.github.pallax03.wizard.domain.lobby.{Lobby, LobbyId, LobbyStatus, SystemEvent}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.util.{LogContext, WizardLogger}

/**
 * Pure application service orchestrating player turn deadlines, AFK strikes, and disconnect grace
 * replacements without any Vert.x or Redis dependencies.
 */
class TurnTimerService(
    turnTimerPort: TurnTimerPort,
    gameEngine: GameCommandPort & GameLifecyclePort,
    lobbyStatePort: LobbyStatePort
)(using ExecutionContext):

  def handleTurnEvent(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    lobbyStatePort
      .getLobby(lobbyId)
      .flatMap:
        case Right(lobby) if lobby.status == LobbyStatus.IN_GAME =>
          lobby.players.find(_.id == playerId) match
            case Some(player) =>
              turnTimerPort.armTurnTimer(
                lobbyId,
                playerId,
                lobby.configuration.calculateTTL(player)
              )
            case None => Future.unit
        case _ => Future.unit
      .recover(_ => ())

  def handlePresenceEvent(lobbyId: LobbyId): Future[Unit] =
    lobbyStatePort
      .getLobby(lobbyId)
      .flatMap:
        case Right(lobby) => syncDisconnectTimer(lobbyId, lobby)
        case Left(_)      => Future.unit
      .recover(_ => ())

  private def syncDisconnectTimer(lobbyId: LobbyId, lobby: Lobby): Future[Unit] =
    if !lobby.status.existGame then Future.unit
    else if lobby.status == LobbyStatus.DISCONNECTING then
      turnTimerPort.armDisconnectTimer(lobbyId, lobby.configuration.timer)
    else turnTimerPort.clearDisconnectTimer(lobbyId)

  private def handleHumanStrike(
      lobbyId: LobbyId,
      playerId: PlayerId,
      maxStrikes: Int
  ): Future[Unit] =
    lobbyStatePort
      .updateLobby[Int](lobbyId)(l =>
        l.updateStrikes(playerId, 1)
          .map((s, nl) => (s, nl, Some(SystemEvent.strikesUpdated(playerId, s))))
      )
      .flatMap:
        case Right(strikes) if strikes >= maxStrikes =>
          lobbyStatePort
            .updateLobby[Lobby](lobbyId)(l =>
              l.handleOnlineStatusChange(playerId, false)
                .map(nl => (nl, nl, Some(SystemEvent.offline(playerId))))
            )
            .flatMap:
              case Right(newLobby) => syncDisconnectTimer(lobbyId, newLobby)
              case Left(_)         => Future.unit
        case Right(_) => gameEngine.forceFallbackAction(lobbyId, playerId)
        case Left(_)  => Future.unit

  def handleTurnTimeout(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    lobbyStatePort
      .getLobby(lobbyId)
      .flatMap:
        case Right(lobby) if lobby.status == LobbyStatus.IN_GAME =>
          lobby.players.find(_.id == playerId) match
            case Some(player) if player.isBot =>
              gameEngine.forceFallbackAction(lobbyId, playerId)
            case Some(_) =>
              handleHumanStrike(lobbyId, playerId, lobby.configuration.maxStrikes)
            case None => Future.unit
        case _ => Future.unit
      .recover: ex =>
        given LogContext = LogContext(lobbyId, playerId)
        WizardLogger.error(s"Timer action failed: ${ex.getMessage}")

  def handleDisconnectTimeout(lobbyId: LobbyId): Future[Unit] =
    lobbyStatePort
      .updateLobby[(List[PlayerId], LobbyStatus)](lobbyId): lobby =>
        if lobby.status == LobbyStatus.DISCONNECTING then
          val (offlineIds, newLobby) = lobby.replaceOfflinePlayersWithBots()
          Right(((offlineIds, newLobby.status), newLobby, None))
        else Right(((Nil, lobby.status), lobby, None))
      .flatMap:
        case Right((offlineIds, newStatus)) if offlineIds.nonEmpty =>
          for
            _ <- offlineIds.traverse_(pid =>
              lobbyStatePort.publishSystemEvent(lobbyId, SystemEvent.afkReplaced(pid))
            )
            _ <-
              if newStatus == LobbyStatus.IN_GAME then gameEngine.resumeGame(lobbyId)
              else Future.unit
          yield ()
        case _ => Future.unit
      .recover: ex =>
        given LogContext = LogContext(lobbyId)
        WizardLogger.error(s"Disconnect timer failed: ${ex.getMessage}")
