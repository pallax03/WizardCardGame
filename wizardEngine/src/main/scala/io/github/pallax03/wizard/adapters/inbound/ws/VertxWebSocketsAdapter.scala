package io.github.pallax03.wizard.adapters.inbound.ws

import scala.collection.concurrent.TrieMap
import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.Future

import io.vertx.core.Vertx
import io.vertx.core.buffer.Buffer
import io.vertx.core.http.ServerWebSocket

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.application.ports.inbound.GameEnginePort
import io.github.pallax03.wizard.application.ports.outbound.{
  LobbyStatePort,
  PubSubPort,
  Subscription
}
import io.github.pallax03.wizard.domain.lobby.{
  ChatMessage,
  LobbyError,
  LobbyId,
  LobbyStatus,
  SystemEvent
}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.presentation.domain.lobby.LobbyCodecs.given
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*
import io.github.pallax03.wizard.presentation.ws.WsMessageCodecs.given
import io.github.pallax03.wizard.util.FutureSyntax.*
import io.github.pallax03.wizard.util.{LogContext, WizardLogger}

/** Internal container tracking an active WebSocket client session and its associated resources. */
case class ClientSession(ws: ServerWebSocket, sub: Subscription, pingTimerId: Long)

object VertxWebSocketsAdapter:
  private val PING_INTERVAL_MS: Long = 20000
  private val PONG_TIMEOUT_MS: Long = 60000

/**
 * Vert.x WebSocket adapter implementing [[io.github.pallax03.wizard.application.ports.outbound.WebSocketsPort]].
 *
 * Bridges client [[ServerWebSocket]] sessions with distributed Redis Pub/Sub channels:
 *  - Event Streaming: Subscribes clients to both broadcast and unicast game events via [[PubSubPort]].
 *  - Heartbeat & Liveness: Runs a periodic 20-second ping timer with a 60-second pong timeout to detect dead sockets.
 *  - Presence Tracking: Marks players online on connect, broadcasts [[SystemEvent.online]],
 *    and resumes paused games when applicable.
 *  - Resource Cleanup: Cancels heartbeat timers, closes subscriptions, and broadcasts [[SystemEvent.offline]] on disconnect.
 */
class VertxWebSocketsAdapter(
    val vertx: Vertx,
    val pubSubPort: PubSubPort,
    val lobbyStatePort: LobbyStatePort,
    val gameEngineInPort: GameEnginePort
) extends WebSocketsPort:

  private val sessions: TrieMap[(LobbyId, PlayerId), ClientSession] = TrieMap.empty

  /** @inheritdoc */
  override def subscribeToLobbyEvents(
      lobbyId: LobbyId,
      playerId: PlayerId,
      ws: ServerWebSocket
  ): Future[Unit] =
    ws.closeHandler: _ =>
      this.close(lobbyId, playerId).fireAndForget("ws close")
    ws.exceptionHandler: _ =>
      this.close(lobbyId, playerId).fireAndForget("ws exception close")

    ws.textMessageHandler: text =>
      text.decodeAs[ChatMessage] match
        case Right(msg) =>
          val channel = msg.destinationId.fold(
            ChannelsKeys.pubSubLobbyChannel(lobbyId)
          )(destId => ChannelsKeys.pubSubLobbyPlayerChannel(lobbyId, destId))
          pubSubPort.publish(channel, msg.toJson).fireAndForget("ws chat publish")
        case Left(err) =>
          given LogContext = LogContext(lobbyId, playerId)
          WizardLogger.warn(s"Rejected malformed WebSocket message: ${err.getMessage}")
          ws.writeTextMessage(
            (LobbyError.InternalServerError("INVALID_WS_MESSAGE"): LobbyError).toJson
          ).discard()

    pubSubPort
      .subscribePlayer(lobbyId, playerId, rawJson => ws.writeTextMessage(rawJson).discard())
      .flatMap: sub =>
        sessions.update((lobbyId, playerId), ClientSession(ws, sub, setupHeartbeat(ws)))
        lobbyStatePort
          .updateLobby[LobbyStatus](lobbyId): lobby =>
            lobby
              .handleOnlineStatusChange(playerId, true)
              .map(newLobby => (newLobby.status, newLobby, Some(SystemEvent.online(playerId))))
          .flatMap:
            case Right(lobbyStatus) =>
              val publishPresence =
                pubSubPort.publish(ChannelsKeys.LOBBY_PRESENCE_CHANNEL, lobbyId.toString)
              if lobbyStatus != LobbyStatus.PAUSED && lobbyStatus.existGame then
                publishPresence.flatMap(_ => gameEngineInPort.resumeGame(lobbyId))
              else publishPresence
            case Left(_) => Future.unit

  private def setupHeartbeat(ws: ServerWebSocket): Long =
    var lastPong = System.currentTimeMillis()
    ws.pongHandler(_ => lastPong = System.currentTimeMillis())

    vertx.setPeriodic(
      VertxWebSocketsAdapter.PING_INTERVAL_MS,
      _ =>
        if System.currentTimeMillis() - lastPong > VertxWebSocketsAdapter.PONG_TIMEOUT_MS then
          if !ws.isClosed then ws.close().discard()
        else if !ws.isClosed then ws.writePing(Buffer.buffer("ping")).discard()
    )

  /** @inheritdoc */
  override def close(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    sessions.remove((lobbyId, playerId)) match
      case Some(session) =>
        if !session.ws.isClosed then session.ws.close().discard()
        vertx.stopTimer(session.pingTimerId)
        session.sub
          .cancel()
          .flatMap: _ =>
            lobbyStatePort
              .updateLobby[Unit](lobbyId): lobby =>
                lobby
                  .handleOnlineStatusChange(playerId, false)
                  .map(newLobby => ((), newLobby, Some(SystemEvent.offline(playerId))))
              .flatMap:
                case Right(_) =>
                  pubSubPort.publish(ChannelsKeys.LOBBY_PRESENCE_CHANNEL, lobbyId.toString)
                case Left(_) => Future.unit
      case None =>
        Future.unit
