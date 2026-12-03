package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.{ExecutionContext, Future}

import cats.syntax.all.*

import io.vertx.redis.client.{Command, Redis, Request}

import io.github.pallax03.wizard.adapters.{ChannelsKeys, LobbyPlayer}
import io.github.pallax03.wizard.application.ports.outbound.TurnTimerPort
import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.presentation.internal.LobbyPlayerCodecs.given
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*
import io.github.pallax03.wizard.util.FutureSyntax.*

/** Redis-backed [[TurnTimerPort]] using keyspace-expiring keys (`SET ... EX` / `DEL`). */
class RedisTurnTimerAdapter(redisClient: Redis)(using ExecutionContext) extends TurnTimerPort:

  override def enableExpirationEvents(): Future[Unit] =
    redisClient
      .send(
        Request.cmd(Command.create("CONFIG")).arg("SET").arg("notify-keyspace-events").arg("Ex")
      )
      .asScala
      .void

  override def armTurnTimer(lobbyId: LobbyId, playerId: PlayerId, ttlSeconds: Int): Future[Unit] =
    RedisSupport.setWithTTL(
      redisClient,
      ChannelsKeys.turnTimer(lobbyId, playerId),
      "1",
      ttlSeconds.toString
    )

  override def clearTurnTimer(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    RedisSupport.del(redisClient, ChannelsKeys.turnTimer(lobbyId, playerId))

  override def armDisconnectTimer(lobbyId: LobbyId, ttlSeconds: Int): Future[Unit] =
    RedisSupport.setWithTTL(
      redisClient,
      ChannelsKeys.disconnectTimer(lobbyId),
      "1",
      ttlSeconds.toString
    )

  override def clearDisconnectTimer(lobbyId: LobbyId): Future[Unit] =
    RedisSupport.del(redisClient, ChannelsKeys.disconnectTimer(lobbyId))

  override def notifyTurn(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    RedisSupport.publish(
      redisClient,
      ChannelsKeys.TURN_EVENTS_CHANNEL,
      LobbyPlayer(lobbyId, playerId).toJson
    )
