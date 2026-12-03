package io.github.pallax03.wizard.adapters.inbound.ws

import scala.util.Success

import io.vertx.core.http.HttpServerOptions
import io.vertx.core.{AbstractVerticle, Promise as VertxPromise}
import io.vertx.ext.web.{Router, RoutingContext}

import io.github.pallax03.wizard.adapters.inbound.http.{ApiError, ApiSupport}
import io.github.pallax03.wizard.application.ports.outbound.LobbyStatePort
import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.presentation.http.HttpCodecs.given
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.toJson
import io.github.pallax03.wizard.util.FutureSyntax.*

import sttp.model.StatusCode

/**
 * Vert.x HTTP server verticle hosting the real-time WebSocket gateway.
 *
 *  - Authenticates the player against [[LobbyStatePort.getAuthLobby]].
 *  - On success: Upgrades connection to WebSocket and invokes [[VertxWebSocketsAdapter.subscribeToLobbyEvents]].
 *  - On failure: Closes socket with the status code mapped via [[ApiSupport.statusCodeFor]].
 *  - Enforces a 60-second idle timeout.
 */
class WebSocketsVerticle(
    wsPortAdapter: VertxWebSocketsAdapter,
    lobbyStatePort: LobbyStatePort,
    port: Int
) extends AbstractVerticle:

  private val WS_IDLE_TIMEOUT_SECONDS: Int = 60

  override def start(startPromise: VertxPromise[Void]): Unit =
    val router = Router.router(vertx)
    router
      .route(WebSocketEndpoints.vertxRoutePath)
      .handler: ctx =>
        val req = ctx.request()
        (
          Option(req.getParam(ApiSupport.LobbyIdParam)),
          Option(req.getParam(WebSocketEndpoints.SecretParam))
        ) match
          case (Some(lobbyIdStr), Some(secret)) =>
            upgradeAndSubscribe(ctx, LobbyId(lobbyIdStr), secret)
          case _ =>
            req.response().setStatusCode(StatusCode.BadRequest.code).end().discard()

    val options = HttpServerOptions().setIdleTimeout(WS_IDLE_TIMEOUT_SECONDS)
    vertx
      .createHttpServer(options)
      .requestHandler(router)
      .listen(port)
      .completePromise(startPromise)

  private def upgradeAndSubscribe(
      ctx: RoutingContext,
      lobbyId: LobbyId,
      secret: String
  ): Unit =
    ctx
      .request()
      .toWebSocket
      .onDone: res =>
        if res.succeeded() then
          val ws = res.result()
          lobbyStatePort
            .getAuthLobby(lobbyId, secret)
            .onVertxComplete(ctx):
              case Success(Right((player, _))) =>
                wsPortAdapter
                  .subscribeToLobbyEvents(lobbyId, player.id, ws)
                  .fireAndForget("ws subscribe")
              case Success(Left(err)) =>
                val apiErr = ApiError.Lobby(err)
                ws.close(ApiSupport.statusCodeFor(apiErr).code.toShort, apiErr.toJson).discard()
              case _ =>
                ws.close(StatusCode.InternalServerError.code.toShort, "Internal Server Error")
                  .discard()
