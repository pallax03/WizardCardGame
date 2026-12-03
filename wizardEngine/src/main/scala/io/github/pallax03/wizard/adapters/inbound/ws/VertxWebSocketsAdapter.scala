package io.github.pallax03.wizard.adapters.inbound.ws

import scala.collection.concurrent.TrieMap
import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.Future

import io.vertx.core.Vertx
import io.vertx.core.buffer.Buffer
import io.vertx.core.http.ServerWebSocket

import io.github.pallax03.wizard.adapters.inbound.http.ApiError
import io.github.pallax03.wizard.application.ports.outbound.{PubSubPort, Subscription}
import io.github.pallax03.wizard.application.services.PlayerSessionService
import io.github.pallax03.wizard.domain.lobby.{ChatMessage, LobbyId}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.presentation.http.HttpCodecs.given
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
 * Vert.x WebSocket adapter bridging client [[ServerWebSocket]] sessions with [[PubSubPort]] and
 * [[PlayerSessionService]].
 */
class VertxWebSocketsAdapter(
    val vertx: Vertx,
    val pubSubPort: PubSubPort,
    val sessionService: PlayerSessionService
):

  private val sessions: TrieMap[(LobbyId, PlayerId), ClientSession] = TrieMap.empty

  def subscribeToLobbyEvents(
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
          sessionService.routeChatMessage(lobbyId, msg).fireAndForget("ws chat publish")
        case Left(err) =>
          given LogContext = LogContext(lobbyId, playerId)
          WizardLogger.warn(s"Rejected malformed WebSocket message: ${err.getMessage}")
          ws.writeTextMessage(
            (ApiError.Internal("INVALID_WS_MESSAGE"): ApiError).toJson
          ).discard()

    pubSubPort
      .subscribePlayer(lobbyId, playerId, rawJson => ws.writeTextMessage(rawJson).discard())
      .flatMap: sub =>
        sessions.update((lobbyId, playerId), ClientSession(ws, sub, setupHeartbeat(ws)))
        sessionService.onPlayerConnected(lobbyId, playerId)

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

  def close(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    sessions.remove((lobbyId, playerId)) match
      case Some(session) =>
        if !session.ws.isClosed then session.ws.close().discard()
        vertx.stopTimer(session.pingTimerId)
        session.sub
          .cancel()
          .flatMap(_ => sessionService.onPlayerDisconnected(lobbyId, playerId))
      case None =>
        Future.unit
