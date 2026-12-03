package io.github.pallax03.wizard.application.services

import scala.concurrent.{ExecutionContext, Future}

import io.github.pallax03.wizard.application.ports.inbound.GameLifecyclePort
import io.github.pallax03.wizard.application.ports.outbound.{LobbyStatePort, PubSubPort}
import io.github.pallax03.wizard.domain.lobby.{ChatMessage, LobbyId, LobbyStatus, SystemEvent}
import io.github.pallax03.wizard.domain.model.basic.PlayerId

/**
 * Pure application service managing player WebSocket session lifecycle (online/offline presence,
 * paused-game resumption, and chat message routing) without Vert.x or Redis dependencies.
 */
class PlayerSessionService(
    lobbyStatePort: LobbyStatePort,
    pubSubPort: PubSubPort,
    gameLifecycle: GameLifecyclePort
)(using ExecutionContext):

  def onPlayerConnected(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    lobbyStatePort
      .updateLobby[LobbyStatus](lobbyId): lobby =>
        lobby
          .handleOnlineStatusChange(playerId, true)
          .map(nl => (nl.status, nl, Some(SystemEvent.online(playerId))))
      .flatMap:
        case Right(lobbyStatus) =>
          val publishPresence = pubSubPort.publishPresence(lobbyId)
          if lobbyStatus != LobbyStatus.PAUSED && lobbyStatus.existGame then
            publishPresence.flatMap(_ => gameLifecycle.resumeGame(lobbyId))
          else publishPresence
        case Left(_) => Future.unit

  def onPlayerDisconnected(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    lobbyStatePort
      .updateLobby[Unit](lobbyId): lobby =>
        lobby
          .handleOnlineStatusChange(playerId, false)
          .map(nl => ((), nl, Some(SystemEvent.offline(playerId))))
      .flatMap:
        case Right(_) => pubSubPort.publishPresence(lobbyId)
        case Left(_)  => Future.unit

  def routeChatMessage(lobbyId: LobbyId, msg: ChatMessage): Future[Unit] =
    pubSubPort.publishChat(lobbyId, msg)
