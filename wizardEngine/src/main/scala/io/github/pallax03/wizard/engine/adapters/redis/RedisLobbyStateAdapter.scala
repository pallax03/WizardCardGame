package io.github.pallax03.wizard.engine.adapters.redis

import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.Future

import cats.syntax.all.*

import io.vertx.redis.client.{Command, Redis, Request}

import io.github.pallax03.wizard.codecs.engine.lobby.LobbyCodecs.given
import io.github.pallax03.wizard.codecs.engine.lobby.SystemEventCodecs.given
import io.github.pallax03.wizard.codecs.syntax.CodecSyntax.*
import io.github.pallax03.wizard.engine.lobby.*
import io.github.pallax03.wizard.engine.model.basic.PlayerId
import io.github.pallax03.wizard.engine.ports.LobbyStatePort
import io.github.pallax03.wizard.util.FutureSyntax.*
import io.github.pallax03.wizard.util.{ChannelsKeys, RedisUtil}

/**
 * Redis adapter for [[io.github.pallax03.wizard.engine.ports.LobbyStatePort]].
 *
 * Implements distributed lobby storage using Redis Key-Value and atomic Compare-And-Swap (CAS)
 * mutations via [[RedisCasScripts.casScript]] and [[RedisCasScripts.casLoop]].
 *
 * Concurrency Model:
 *  - On mutation (`updateLobby`, `addPlayer`, `setPlayerOnlineStatus`), reads the raw JSON state.
 *  - Skips the Redis write and [[SystemEvent]] broadcast if the serialized state is unchanged.
 *  - Submits Lua script to update the record only if the raw JSON matches what was read.
 *  - Retries up to [[RedisCasScripts.MaxRetries]] times on concurrent modification, then returns
 *    `Left(LobbyError.InternalServerError("CAS_CONFLICT"))`.
 *  - Broadcasts any resulting [[SystemEvent]] on `pubSubLobbyChannel` upon successful write.
 */
class RedisLobbyStateAdapter(redisClient: Redis) extends LobbyStatePort:

  /** @inheritdoc */
  override def getLobby(lobbyId: LobbyId): Future[Either[LobbyError, Lobby]] =
    val req = Request.cmd(Command.GET).arg(ChannelsKeys.lobby(lobbyId))
    redisClient
      .send(req)
      .asScala
      .map:
        case null     => Left(LobbyError.LobbyNotFound)
        case response => response.toString.decodeAs[Lobby].left.map(_ => LobbyError.LobbyNotFound)

  /** @inheritdoc */
  override def getAuthLobby(
      lobbyId: LobbyId,
      secret: String
  ): Future[Either[LobbyError, (Player, Lobby)]] =
    getLobby(lobbyId).map:
      case Right(lobby) => lobby.authenticate(secret).map(player => (player, lobby))
      case Left(err)    => Left(err)

  private def publishEventIfPresent(
      lobbyId: LobbyId,
      eventOpt: Option[SystemEvent]
  ): Future[Unit] =
    eventOpt match
      case Some(ev) =>
        val req = Request
          .cmd(Command.PUBLISH)
          .arg(ChannelsKeys.pubSubLobbyChannel(lobbyId))
          .arg(ev.toJson)
        redisClient.send(req).asScala.void
      case None => Future.unit

  private def upsertLobby[A](lobbyId: LobbyId)(
      f: Option[Lobby] => Either[LobbyError, (A, Lobby, Option[SystemEvent])]
  ): Future[Either[LobbyError, A]] =
    RedisCasScripts.casLoop[Either[LobbyError, A]](
      redisClient,
      ChannelsKeys.lobby(lobbyId),
      Future.successful(Left(LobbyError.InternalServerError("CAS_CONFLICT")))
    ): raw =>
      Future.successful:
        raw.traverse(_.decodeAs[Lobby]).left.map(_ => LobbyError.LobbyNotFound).flatMap(f) match
          case Left(err) => Left(Left(err))
          case Right((res, newLobby, ev)) =>
            Right((newLobby.toJson, Right(res), () => publishEventIfPresent(lobbyId, ev)))

  /** @inheritdoc */
  override def updateLobby[A](lobbyId: LobbyId)(
      f: Lobby => Either[LobbyError, (A, Lobby, Option[SystemEvent])]
  ): Future[Either[LobbyError, A]] =
    upsertLobby(lobbyId):
      case Some(lobby) => f(lobby)
      case None        => Left(LobbyError.LobbyNotFound)

  /** @inheritdoc */
  override def deleteLobby(lobbyId: LobbyId): Future[Either[LobbyError, Unit]] =
    redisClient
      .send(Request.cmd(Command.DEL).arg(ChannelsKeys.lobby(lobbyId)))
      .asScala
      .map(_ => Right(()))

  /** @inheritdoc */
  override def addPlayer(
      lobbyId: LobbyId,
      name: String,
      difficulty: Option[BotsDifficulty],
      secret: Option[String] = None
  ): Future[Either[LobbyError, Player]] =
    upsertLobby(lobbyId): optLobby =>
      val lobby =
        optLobby.getOrElse(
          Lobby(
            lobbyId,
            List.empty,
            LobbyStatus.WAITING,
            GameConfiguration(),
            System.currentTimeMillis()
          )
        )
      lobby
        .addPlayer(name, difficulty, secret)
        .map:
          case (p, l) => (p, l, Some(SystemEvent.joined(p.id)))

  /** @inheritdoc */
  override def setPlayerOnlineStatus(
      lobbyId: LobbyId,
      playerId: PlayerId,
      isOnline: Boolean
  ): Future[Option[LobbyStatus]] =
    updateLobby[Lobby](lobbyId) { lobby =>
      lobby.handleOnlineStatusChange(playerId, isOnline).map { newLobby =>
        (newLobby, newLobby, None)
      }
    }.flatMap {
      case Left(_)         => Future.successful(None)
      case Right(newLobby) => manageDisconnectTimer(lobbyId, newLobby, isOnline).map(Some(_))
    }

  private def manageDisconnectTimer(
      lobbyId: LobbyId,
      lobby: Lobby,
      isOnline: Boolean
  ): Future[LobbyStatus] =
    if !lobby.status.existGame then Future.successful(lobby.status)
    else if isOnline && lobby.status != LobbyStatus.DISCONNECTING then
      redisClient
        .send(Request.cmd(Command.DEL).arg(ChannelsKeys.disconnectTimer(lobbyId)))
        .asScala
        .map(_ => lobby.status)
    else if !isOnline && lobby.status == LobbyStatus.DISCONNECTING then
      redisClient
        .send(
          RedisUtil.setWithDefaultTTL(
            ChannelsKeys.disconnectTimer(lobbyId),
            "1",
            lobby.configuration.timer.toString
          )
        )
        .asScala
        .map(_ => lobby.status)
    else Future.successful(lobby.status)

  override def clearPlayerStrikes(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    updateLobby[Unit](lobbyId) { lobby =>
      lobby
        .resetStrikes(playerId)
        .map(newLobby => ((), newLobby, Some(SystemEvent.strikesUpdated(playerId, 0))))
    }.void

  override def incrementPlayerStrikes(lobbyId: LobbyId, playerId: PlayerId): Future[Int] =
    updateLobby[Int](lobbyId) { lobby =>
      lobby.updateStrikes(playerId, 1).map { case (newStrikes, newLobby) =>
        (newStrikes, newLobby, Some(SystemEvent.strikesUpdated(playerId, newStrikes)))
      }
    }.flatMap {
      case Left(err)      => Future.failed(new Exception(err.toString))
      case Right(strikes) => Future.successful(strikes)
    }
