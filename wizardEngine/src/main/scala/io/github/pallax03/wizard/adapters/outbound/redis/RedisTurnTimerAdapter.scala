package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.{ExecutionContext, Future}

import cats.syntax.all.*

import io.vertx.redis.client.{Command, Redis, Request}

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.adapters.outbound.redis.RedisUtil
import io.github.pallax03.wizard.application.ports.outbound.TurnTimerPort
import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.basic.PlayerId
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
    redisClient
      .send(
        RedisUtil.setWithDefaultTTL(
          ChannelsKeys.turnTimer(lobbyId, playerId),
          "1",
          ttlSeconds.toString
        )
      )
      .asScala
      .void

  override def armDisconnectTimer(lobbyId: LobbyId, ttlSeconds: Int): Future[Unit] =
    redisClient
      .send(
        RedisUtil.setWithDefaultTTL(
          ChannelsKeys.disconnectTimer(lobbyId),
          "1",
          ttlSeconds.toString
        )
      )
      .asScala
      .void

  override def clearDisconnectTimer(lobbyId: LobbyId): Future[Unit] =
    redisClient
      .send(Request.cmd(Command.DEL).arg(ChannelsKeys.disconnectTimer(lobbyId)))
      .asScala
      .void
