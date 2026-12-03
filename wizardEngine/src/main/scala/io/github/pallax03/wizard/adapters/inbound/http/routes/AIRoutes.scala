package io.github.pallax03.wizard.adapters.inbound.http.routes

import scala.concurrent.{ExecutionContext, Future}

import cats.data.EitherT
import cats.implicits.*

import io.github.pallax03.wizard.adapters.inbound.http.ApiError
import io.github.pallax03.wizard.adapters.inbound.http.endpoints.AIEndpoints
import io.github.pallax03.wizard.application.ports.outbound.LobbyStatePort
import io.github.pallax03.wizard.application.services.{AIError, AIService}
import io.github.pallax03.wizard.domain.lobby.{LobbyError, LobbyId}
import io.github.pallax03.wizard.domain.model.basic.PlayerId

import sttp.tapir.server.ServerEndpoint

/**
 * Tapir HTTP server routes connecting AI advisor endpoints ([[AIEndpoints]]) to the underlying [[AIPort]].
 *
 * Implements authentication validation against [[LobbyStatePort]] prior to querying the Prolog rule engine
 * for optimal game moves. Translates internal [[AIError]] states into client-facing [[LobbyError]] responses:
 *  - Missing games or missing player states are mapped to [[LobbyError.NotFound]].
 *  - Uncomputable moves or solver failures are mapped to [[LobbyError.IAHintError]].
 *  - Empty hint results are rejected with [[AIError.NoHintFound]].
 *
 * Exposes all endpoints via [[all]] for registration into [[HttpServerVerticle]].
 */
class AIRoutes(lobbyStatePort: LobbyStatePort, aiService: AIService)(using ec: ExecutionContext):

  private def handleHint[A](
      secret: String,
      lobbyId: LobbyId,
      action: PlayerId => Future[Either[AIError, Option[A]]]
  ): Future[Either[ApiError, A]] =
    (for
      playerPair <- EitherT(lobbyStatePort.getAuthLobby(lobbyId, secret))
        .leftMap(ApiError.Lobby.apply)
      player = playerPair._1
      aiResultOpt <- EitherT(action(player.id)).leftMap {
        case AIError.GameNotFound => ApiError.Lobby(LobbyError.GameNotFound)
        case err                  => ApiError.AIHint(err)
      }
      aiResult <- EitherT.fromOption[Future](
        aiResultOpt,
        ApiError.AIHint(AIError.NoHintFound)
      )
    yield aiResult).value

  private val hintBestTrump: ServerEndpoint[Any, Future] =
    AIEndpoints.bestTrump
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic(secret =>
        lobbyId => handleHint(secret, lobbyId, aiService.resolvedTrumpColor(lobbyId, _))
      )

  private val hintBestBid: ServerEndpoint[Any, Future] =
    AIEndpoints.bestBid
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic(secret => lobbyId => handleHint(secret, lobbyId, aiService.placeBid(lobbyId, _)))

  private val hintBestCard: ServerEndpoint[Any, Future] =
    AIEndpoints.bestCard
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic(secret => lobbyId => handleHint(secret, lobbyId, aiService.bestCard(lobbyId, _)))

  val all: List[ServerEndpoint[Any, Future]] = List(
    hintBestTrump,
    hintBestBid,
    hintBestCard
  )
