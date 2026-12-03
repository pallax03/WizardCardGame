package io.github.pallax03.wizard.engine.adapters.redis

import scala.concurrent.{ExecutionContext, Future}

import cats.syntax.all.*

import io.vertx.redis.client.{Command, Redis, Request}

import io.github.pallax03.wizard.engine.lobby.LobbyId
import io.github.pallax03.wizard.engine.model.basic.PlayerId
import io.github.pallax03.wizard.engine.ports.TurnTimerPort
import io.github.pallax03.wizard.util.FutureSyntax.*
import io.github.pallax03.wizard.util.{ChannelsKeys, RedisUtil}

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
