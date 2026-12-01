package io.github.pallax03.wizard.application.web.http.routes

import scala.concurrent.{ExecutionContext, Future}

import io.github.pallax03.wizard.application.web.http.*
import io.github.pallax03.wizard.application.web.http.endpoints.*
import io.github.pallax03.wizard.engine.lobby.*
import io.github.pallax03.wizard.engine.model.core.AbortedGameException
import io.github.pallax03.wizard.engine.ports.{InboundPort, LobbyStatePort}

import sttp.tapir.server.ServerEndpoint

/**
 * Tapir HTTP server routes orchestrating the lobby lifecycle, player matchmaking, and game session state.
 *
 * Coordinates REST interactions between distributed lobby storage ([[LobbyStatePort]]) and active game
 * engine execution ([[InboundPort]]). Enforces the following operational invariants:
 *  - Player onboarding: human participants receive a unique secret token for authentication; automated bot
 *    participants omit secrets.
 *  - Lifecycle state machine: validates state transitions between [[LobbyStatus.WAITING]],
 *    [[LobbyStatus.IN_GAME]], [[LobbyStatus.PAUSED]], and [[LobbyStatus.FINISHED]].
 *  - Lifecycle orchestration: starts or resumes games via [[InboundPort]], broadcasting system events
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
    gameEngine: InboundPort
)(using
    ec: ExecutionContext
):

  import cats.data.EitherT
  import cats.implicits.*

  private def addPlayerToLobby(
      lobbyId: LobbyId,
      req: JoinLobbyRequest
  ): Future[Either[LobbyError, AuthLobbyPlayer]] =
    val actualSecret = req.difficulty match
      case Some(_) => None
      case None    => Some(req.secret.getOrElse(java.util.UUID.randomUUID().toString))

    lobbyStatePort
      .addPlayer(lobbyId, req.name, req.difficulty, actualSecret)
      .map:
        case Right(player) => Right(AuthLobbyPlayer(lobbyId, player.id, player.secret))
        case Left(error)   => Left(error)

  private val createLobbyEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.createLobby.serverLogic { req => addPlayerToLobby(LobbyId.generate, req) }

  private val joinLobbyEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.joinLobby.serverLogic { (lobbyId, req) => addPlayerToLobby(lobbyId, req) }

  private val getLobbyInfoEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.getLobbyInfo.serverLogic { lobbyId =>
      EitherT(lobbyStatePort.getLobby(lobbyId)).map { lobby =>
        LobbyStateResponse(
          lobbyId,
          lobby.status,
          lobby.players.map(PublicPlayerInfo.from),
          lobby.configuration,
          lobby.createdAt
        )
      }.value
    }

  private val getPlayerGameEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.getPlayerGame
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => lobbyId =>
        (for
          (player, lobby) <- EitherT(lobbyStatePort.getAuthLobby(lobbyId, secret))
          _ <- EitherT.cond[Future](
            lobby.status != LobbyStatus.WAITING,
            (),
            LobbyError.GameNotFound
          )
          state <- EitherT(
            gameEngine
              .getState(lobbyId, player.id)
              .map(_.toRight(Future.successful(Left(LobbyError.GameNotFound))))
              .recover { case age: AbortedGameException => Left(Future.failed(age)) }
              .flatMap {
                case Right(gameState) => Future.successful(Right(gameState))
                case Left(outcome) =>
                  lobbyStatePort
                    .updateLobby(lobbyId)(l =>
                      Right(((), l.copy(status = LobbyStatus.WAITING), None))
                    ) >> outcome
              }
          )
        yield state).value
      }

  private val startGameEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.startGame
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => lobbyId =>
        EitherT(lobbyStatePort.updateAuthLobby[Lobby](lobbyId, secret) { (player, lobby) =>
          for _ <- lobby.validateStartOrResume
          yield (
            lobby,
            lobby.copy(status = LobbyStatus.IN_GAME),
            if lobby.status == LobbyStatus.PAUSED then Option(SystemEvent.resumed(player.id))
            else Option.empty
          )
        }).flatMap { oldLobby =>
          EitherT.right[LobbyError](
            if oldLobby.status == LobbyStatus.WAITING then
              gameEngine.startGame(lobbyId, oldLobby.players.map(_.id), oldLobby.configuration)
            else gameEngine.resumeGame(lobbyId)
          )
        }.value
      }

  private val pauseGameEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.pauseGame
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => lobbyId =>
        EitherT(lobbyStatePort.updateAuthLobby[Unit](lobbyId, secret) { (player, lobby) =>
          if lobby.status == LobbyStatus.IN_GAME || lobby.status == LobbyStatus.DISCONNECTING then
            Right(
              ((), lobby.copy(status = LobbyStatus.PAUSED), Some(SystemEvent.paused(player.id)))
            )
          else Left(LobbyError.GameNotFound)
        }).value
      }

  private val updateConfigurationEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.updateConfiguration
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => input =>
        val (lobbyId, config) = input
        EitherT(lobbyStatePort.updateAuthLobby[GameConfiguration](lobbyId, secret) {
          (player, lobby) =>
            config.validate match
              case Left(err) => Left(LobbyError.ConfigurationInvalid(err))
              case Right(_) =>
                Right(
                  (
                    config,
                    lobby.copy(configuration = config),
                    Some(SystemEvent.configUpdated(player.id))
                  )
                )
        }).value
      }

  private val removePlayerEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.removePlayer
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => (lobbyId, playerId) =>
        EitherT(lobbyStatePort.updateAuthLobby[Boolean](lobbyId, secret) { (_, lobby) =>
          if lobby.status == LobbyStatus.WAITING then
            for
              newLobby <- lobby.removePlayer(playerId)
              emptyLobby = newLobby.players.count(_.isHuman) == 0
            yield (emptyLobby, newLobby, Some(SystemEvent.left(playerId)))
          else Left(LobbyError.GameInProgress)
        }).flatMap { emptyLobby =>
          if emptyLobby then EitherT(lobbyStatePort.deleteLobby(lobbyId))
          else EitherT.rightT[Future, LobbyError](())
        }.value
      }

  private val returnLobbyEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.returnLobby
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => lobbyId =>
        EitherT(lobbyStatePort.updateAuthLobby[Unit](lobbyId, secret) { (_, lobby) =>
          if lobby.status == LobbyStatus.FINISHED || lobby.status == LobbyStatus.PAUSED then
            Right(((), lobby.copy(status = LobbyStatus.WAITING), None))
          else if lobby.status.existGame then Left(LobbyError.GameInProgress)
          else Left(LobbyError.GameNotFound)
        }).flatMap { _ =>
          EitherT.right[LobbyError](gameEngine.deleteGame(lobbyId))
        }.value
      }

  private val updateBotToneEndpoint: ServerEndpoint[Any, Future] =
    LobbyEndpoints.updateBotTone
      .serverSecurityLogicSuccess(Future.successful)
      .serverLogic { secret => (lobbyId, botId, req) =>
        EitherT(lobbyStatePort.updateAuthLobby[PublicPlayerInfo](lobbyId, secret) {
          (caller, lobby) =>
            lobby.updateBotTone(botId, req.tone).flatMap { (oldTone, updatedLobby) =>
              updatedLobby.players
                .find(_.id == botId)
                .toRight(LobbyError.PlayerNotFound(botId))
                .map { updatedBot =>
                  val event =
                    if oldTone != req.tone then
                      Some(SystemEvent.botToneChanged(botId, oldTone, req.tone, caller.id))
                    else None
                  (PublicPlayerInfo.from(updatedBot), updatedLobby, event)
                }
            }
        }).value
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
