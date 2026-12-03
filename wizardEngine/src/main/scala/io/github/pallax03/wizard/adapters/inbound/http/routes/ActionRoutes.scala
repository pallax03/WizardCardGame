package io.github.pallax03.wizard.adapters.inbound.http.routes

import scala.concurrent.{ExecutionContext, Future}

import cats.data.EitherT
import cats.implicits.*

import io.github.pallax03.wizard.adapters.inbound.http.ApiError
import io.github.pallax03.wizard.adapters.inbound.http.endpoints.ActionEndpoints
import io.github.pallax03.wizard.application.ports.inbound.GameCommandPort
import io.github.pallax03.wizard.application.ports.outbound.LobbyStatePort
import io.github.pallax03.wizard.domain.lobby.*
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.core.GameAction
import io.github.pallax03.wizard.domain.model.core.GameAction.PlayCard

import sttp.tapir.server.ServerEndpoint

/**
 * Tapir HTTP server routes connecting game action endpoints ([[ActionEndpoints]]) to [[GameCommandPort]].
 *
 * Implements the action submission pipeline for interactive moves (trump resolution, bidding, card play):
 *  1. Authenticates the player's secret token and verifies membership in the specified lobby.
 *  2. Enforces active game state invariants: rejects moves when the lobby is not in [[LobbyStatus.IN_GAME]]
 *     (returning [[ApiError.Lobby]] wrapping [[LobbyError.GamePaused]]).
 *  3. Submits the action to [[GameCommandPort.submitAction]], mapping engine rule violations to
 *     [[ApiError.ActionRejected]].
 *  4. Resets AFK strikes: upon a successful move, clears any accumulated inactivity strikes via
 *     [[Lobby.resetStrikes]] via [[LobbyStatePort.updateLobby]].
 *
 * Exposes all endpoints via [[all]] for registration into [[HttpServerVerticle]].
 */
class ActionRoutes(lobbyStatePort: LobbyStatePort, gameEnginePort: GameCommandPort)(using
    ec: ExecutionContext
):

  private def handleAction(
      secret: String,
      lobbyId: LobbyId,
      actionBuilder: PlayerId => GameAction
  ): Future[Either[ApiError, Unit]] =
    (for
      (player, lobby) <- EitherT(lobbyStatePort.getAuthLobby(lobbyId, secret))
        .leftMap(ApiError.Lobby.apply)
      _ <- EitherT.fromEither[Future](lobby.ensureInGame).leftMap(ApiError.Lobby.apply)
      _ <- EitherT(gameEnginePort.submitAction(lobbyId, actionBuilder(player.id)))
        .leftMap(ApiError.ActionRejected.apply)
      _ <- EitherT.right[ApiError](
        lobbyStatePort
          .updateLobby[Unit](lobbyId)(l =>
            l.resetStrikes(player.id)
              .map(nl => ((), nl, Some(SystemEvent.strikesUpdated(player.id, 0))))
          )
          .void
      )
    yield ()).value

  private val chooseEndpoint: ServerEndpoint[Any, Future] =
    ActionEndpoints.chooseAction
      .serverSecurityLogicSuccess(secret => Future.successful(secret))
      .serverLogic(secret => { case (lobbyId, trumpColor) =>
        handleAction(
          secret,
          lobbyId,
          playerId => GameAction.ResolveTrumpColor(playerId, trumpColor)
        )
      })

  private val placeEndpoint: ServerEndpoint[Any, Future] =
    ActionEndpoints.placeAction
      .serverSecurityLogicSuccess(secret => Future.successful(secret))
      .serverLogic(secret => { case (lobbyId, bid) =>
        handleAction(secret, lobbyId, playerId => GameAction.PlaceBid(playerId, bid))
      })

  private val playEndpoint: ServerEndpoint[Any, Future] =
    ActionEndpoints.playAction
      .serverSecurityLogicSuccess(secret => Future.successful(secret))
      .serverLogic(secret => { case (lobbyId, card) =>
        handleAction(secret, lobbyId, playerId => PlayCard(playerId, card))
      })

  val all: List[ServerEndpoint[Any, Future]] = List(
    chooseEndpoint,
    placeEndpoint,
    playEndpoint
  )
