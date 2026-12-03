package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.Future

import cats.syntax.all.*

import io.vertx.redis.client.{Command, Redis, Request}

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.application.ports.outbound.LobbyStatePort
import io.github.pallax03.wizard.domain.lobby.*
import io.github.pallax03.wizard.presentation.domain.lobby.LobbyCodecs.given
import io.github.pallax03.wizard.presentation.domain.lobby.SystemEventCodecs.given
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*
import io.github.pallax03.wizard.util.FutureSyntax.*

/**
 * Redis adapter for [[io.github.pallax03.wizard.application.ports.outbound.LobbyStatePort]].
 *
 * Implements distributed lobby storage using Redis Key-Value and atomic Compare-And-Swap (CAS)
 * mutations via [[RedisCasScripts.casScript]] and [[RedisCasScripts.casLoop]].
 *
 * Concurrency Model:
 *  - On mutation (`upsertLobby`, `updateLobby`), reads the raw JSON state.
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

  /** @inheritdoc */
  override def upsertLobby[A](lobbyId: LobbyId)(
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
  override def deleteLobby(lobbyId: LobbyId): Future[Either[LobbyError, Unit]] =
    redisClient
      .send(Request.cmd(Command.DEL).arg(ChannelsKeys.lobby(lobbyId)))
      .asScala
      .map(_ => Right(()))

  /** @inheritdoc */
  override def publishSystemEvent(lobbyId: LobbyId, event: SystemEvent): Future[Unit] =
    publishEventIfPresent(lobbyId, Some(event))
