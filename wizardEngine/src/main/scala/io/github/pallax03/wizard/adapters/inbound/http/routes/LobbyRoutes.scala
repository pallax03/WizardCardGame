package io.github.pallax03.wizard.adapters.inbound.http.routes

import scala.concurrent.{ExecutionContext, Future}

import cats.data.EitherT
import cats.implicits.*

import io.github.pallax03.wizard.adapters.inbound.http.*
import io.github.pallax03.wizard.adapters.inbound.http.endpoints.*
import io.github.pallax03.wizard.application.services.LobbyService
import io.github.pallax03.wizard.domain.lobby.*

import sttp.tapir.server.ServerEndpoint

/**
 * Humble Object Tapir HTTP adapter delegating lobby room lifecycle, membership, and configuration
 * endpoints to [[LobbyService]].
 *
 * Exposes all compiled routes through [[all]] for registration into [[HttpServerVerticle]].
 */
class LobbyRoutes(lobbyService: LobbyService)(using ec: ExecutionContext):

  private def addPlayerToLobby(
      lobbyId: LobbyId,
      req: JoinLobbyRequest
  ): Future[Either[ApiError, AuthLobbyPlayer]] =
    EitherT(lobbyService.addPlayer(lobbyId, req.name, req.difficulty, req.secret))
      .leftMap(ApiError.Lobby.apply)
      .map(player => AuthLobbyPlayer(lobbyId, player.id, player.secret))
      .value

  private val createLobbyEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.createLobby.serverLogic { req => addPlayerToLobby(LobbyId.generate, req) }

  private val joinLobbyEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.joinLobby.serverLogic { (lobbyId, req) => addPlayerToLobby(lobbyId, req) }

  private val getLobbyInfoEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.getLobbyInfo.serverLogic { lobbyId =>
      EitherT(lobbyService.getLobby(lobbyId))
        .leftMap(ApiError.Lobby.apply)
        .map { lobby =>
          LobbyStateResponse(
            lobbyId,
            lobby.status,
            lobby.players.map(PublicPlayerInfo.from),
            lobby.configuration,
            lobby.createdAt
          )
        }
        .value
    }

  private val getPlayerGameEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.getPlayerGame
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => lobbyId =>
        EitherT(lobbyService.getPlayerGame(lobbyId, secret)).leftMap(ApiError.Lobby.apply).value
      }

  private val startGameEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.startGame
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => lobbyId =>
        EitherT(lobbyService.startOrResumeGame(lobbyId, secret)).leftMap(ApiError.Lobby.apply).value
      }

  private val pauseGameEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.pauseGame
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => lobbyId =>
        EitherT(lobbyService.pauseGame(lobbyId, secret)).leftMap(ApiError.Lobby.apply).value
      }

  private val updateConfigurationEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.updateConfiguration
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => input =>
        val (lobbyId, config) = input
        EitherT(lobbyService.updateConfiguration(lobbyId, secret, config))
          .leftMap(ApiError.Lobby.apply)
          .value
      }

  private val removePlayerEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.removePlayer
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => (lobbyId, playerId) =>
        EitherT(lobbyService.removePlayer(lobbyId, secret, playerId))
          .leftMap(ApiError.Lobby.apply)
          .value
      }

  private val returnLobbyEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.returnLobby
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => lobbyId =>
        EitherT(lobbyService.returnToLobby(lobbyId, secret)).leftMap(ApiError.Lobby.apply).value
      }

  private val updateBotToneEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.updateBotTone
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => (lobbyId, botId, req) =>
        EitherT(lobbyService.updateBotTone(lobbyId, secret, botId, req.tone))
          .leftMap(ApiError.Lobby.apply)
          .map(PublicPlayerInfo.from)
          .value
      }

  val all: List[ServerEndpoint[Any, Future]] = List(
    createLobbyEndpoint,
    joinLobbyEndpoint,
    getLobbyInfoEndpoint,
    startGameEndpoint,
    pauseGameEndpoint,
    returnLobbyEndpoint,
    updateConfigurationEndpoint,
    removePlayerEndpoint,
    updateBotToneEndpoint,
    getPlayerGameEndpoint
  )
