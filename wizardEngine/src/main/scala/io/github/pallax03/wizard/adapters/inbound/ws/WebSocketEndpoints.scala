package io.github.pallax03.wizard.adapters.inbound.ws

import io.github.pallax03.wizard.adapters.inbound.http.ApiSupport
import io.github.pallax03.wizard.domain.lobby.{ChatMessage, LobbyError, LobbyId, SystemEvent}
import io.github.pallax03.wizard.domain.model.events.WizardEvent
import io.github.pallax03.wizard.presentation.ws.WsMessageCodecs.given

import sttp.capabilities.WebSockets
import sttp.tapir.*
import sttp.tapir.json.circe.*
import sttp.tapir.server.vertx.streams.VertxStreams

/** Union of all server-to-client messages streamed on the lobby WebSocket channel. */
enum WsServerMessage:
  case Domain(event: WizardEvent)
  case System(system: SystemEvent)
  case Chat(chat: ChatMessage)

/**
 * Declarative Tapir WebSocket endpoint contract for real-time lobby event streaming.
 *
 * Serves as the single source of truth for path versioning, authentication query parameters,
 * error responses, and automated AsyncAPI specification generation.
 */
object WebSocketEndpoints:

  val SecretParam: String = "secret"

  val lobbyEvents: Endpoint[
    Unit,
    (LobbyId, String),
    LobbyError,
    VertxStreams.Pipe[ChatMessage, WsServerMessage],
    VertxStreams & WebSockets
  ] =
    ApiSupport.baseWsLobbyEndpoint
      .in(query[String](SecretParam).description("Player authentication secret token"))
      .tag("WebSocket")
      .summary("Lobby real-time event stream & chat")
      .description(
        "Bidirectional WebSocket channel streaming WizardEvents, SystemEvents, and player ChatMessages."
      )
      .out(
        webSocketBody[ChatMessage, CodecFormat.Json, WsServerMessage, CodecFormat.Json](
          VertxStreams
        )
      )

  /** Derives the Vert.x router path template from the Tapir endpoint definition. */
  val vertxRoutePath: String =
    lobbyEvents.showPathTemplate(
      showPathParam = (_, p) => s":${p.name.getOrElse("param")}",
      showQueryParam = None,
      includeAuth = false,
      showNoPathAs = "/"
    )
