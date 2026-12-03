package io.github.pallax03.wizard.adapters.inbound.http.routes

import scala.concurrent.{ExecutionContext, Future}

import io.github.pallax03.wizard.adapters.inbound.http.*
import io.github.pallax03.wizard.adapters.inbound.http.endpoints.*
import io.github.pallax03.wizard.application.ports.outbound.LobbyStatePort
import io.github.pallax03.wizard.application.services.LobbyService
import io.github.pallax03.wizard.domain.lobby.*

import sttp.tapir.server.ServerEndpoint

/**
 * Tapir HTTP server routes orchestrating the lobby lifecycle, player matchmaking, and game session state.
 *
 * Coordinates REST interactions between distributed lobby storage ([[LobbyStatePort]]) and active game
 * engine execution ([[GameEnginePort]]). Enforces the following operational invariants:
 *  - Player onboarding: human participants receive a unique secret token for authentication; automated bot
 *    participants omit secrets.
 *  - Lifecycle state machine: validates state transitions between [[LobbyStatus.WAITING]],
 *    [[LobbyStatus.IN_GAME]], [[LobbyStatus.PAUSED]], and [[LobbyStatus.FINISHED]].
 *  - Lifecycle orchestration: starts or resumes games via [[GameEnginePort]], broadcasting system events
 *    to connected clients.
 *  - Automatic cleanup: deletes the lobby from distributed storage when all human players disconnect or leave
 *    during the waiting phase.
 *  - State reconciliation: gracefully recovers desynchronized lobbies by reverting status to `WAITING` if the
 *    engine cannot locate the running game instance.
 *
 * Exposes all compiled routes through [[all]] for registration into [[HttpServerVerticle]].
 */
class LobbyRoutes(
    lobbyStatePort: LobbyStatePort,
    lobbyService: LobbyService
)(using
    ec: ExecutionContext
):

  import cats.data.EitherT
  import cats.implicits.*

  private def addPlayerToLobby(
      lobbyId: LobbyId,
      req: JoinLobbyRequest
  ): Future[Either[ApiError, AuthLobbyPlayer]] =
    val actualSecret = req.difficulty match
      case Some(_) => None
      case None    => Some(req.secret.getOrElse(java.util.UUID.randomUUID().toString))

    lobbyStatePort
      .upsertLobby[Player](lobbyId): optLobby =>
        optLobby
          .getOrElse(Lobby.empty(lobbyId))
          .addPlayer(req.name, req.difficulty, actualSecret)
          .map((p, l) => (p, l, Some(SystemEvent.joined(p.id))))
      .map:
        case Right(player) => Right(AuthLobbyPlayer(lobbyId, player.id, player.secret))
        case Left(error)   => Left(ApiError.Lobby(error))

  private val createLobbyEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.createLobby.serverLogic { req => addPlayerToLobby(LobbyId.generate, req) }

  private val joinLobbyEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.joinLobby.serverLogic { (lobbyId, req) => addPlayerToLobby(lobbyId, req) }

  private val getLobbyInfoEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.getLobbyInfo.serverLogic { lobbyId =>
      EitherT(lobbyStatePort.getLobby(lobbyId))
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
        EitherT(lobbyStatePort.updateAuthLobby[Unit](lobbyId, secret) { (player, lobby) =>
          lobby.pause.map(newLobby => ((), newLobby, Some(SystemEvent.paused(player.id))))
        }).leftMap(ApiError.Lobby.apply).value
      }

  private val updateConfigurationEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.updateConfiguration
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => input =>
        val (lobbyId, config) = input
        EitherT(lobbyStatePort.updateAuthLobby[GameConfiguration](lobbyId, secret) {
          (player, lobby) =>
            lobby
              .updateConfiguration(config)
              .map(newLobby => (config, newLobby, Some(SystemEvent.configUpdated(player.id))))
        }).leftMap(ApiError.Lobby.apply).value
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
        EitherT(lobbyStatePort.updateAuthLobby[PublicPlayerInfo](lobbyId, secret) {
          (caller, lobby) =>
            lobby.updateBotTone(botId, req.tone).map { (oldTone, updatedBot, updatedLobby) =>
              val event =
                if oldTone != req.tone then
                  Some(SystemEvent.botToneChanged(botId, oldTone, req.tone, caller.id))
                else None
              (PublicPlayerInfo.from(updatedBot), updatedLobby, event)
            }
        }).leftMap(ApiError.Lobby.apply).value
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
