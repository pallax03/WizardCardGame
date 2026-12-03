package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.{ExecutionContext, Future}

import cats.syntax.all.*

import io.circe.Codec
import io.circe.generic.semiauto.deriveCodec

import io.vertx.redis.client.{Command, Redis, Request}

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.application.ports.outbound.{
  PubSubPort,
  Subscription,
  TurnTimerPort
}
import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.presentation.domain.lobby.LobbyCodecs.given
import io.github.pallax03.wizard.presentation.domain.model.basic.PlayerIdCodecs.given
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*
import io.github.pallax03.wizard.util.FutureSyntax.*

/** Redis-backed [[TurnTimerPort]] using keyspace-expiring keys (`SET ... EX` / `DEL`) and Pub/Sub. */
class RedisTurnTimerAdapter(redisClient: Redis, pubSubPort: PubSubPort)(using ExecutionContext)
    extends TurnTimerPort:

  private final case class TurnEventPayload(lobbyId: LobbyId, playerId: PlayerId)
  private given Codec[TurnEventPayload] = deriveCodec[TurnEventPayload]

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
    pubSubPort.publish(
      ChannelsKeys.TURN_EVENTS_CHANNEL,
      TurnEventPayload(lobbyId, playerId).toJson
    )

  override def subscribeTurnEvents(onTurn: (LobbyId, PlayerId) => Unit): Future[Subscription] =
    pubSubPort.subscribe(
      ChannelsKeys.TURN_EVENTS_CHANNEL,
      msg => msg.decodeAs[TurnEventPayload].foreach(p => onTurn(p.lobbyId, p.playerId))
    )

  override def subscribePresenceEvents(onPresence: LobbyId => Unit): Future[Subscription] =
    pubSubPort.subscribe(
      ChannelsKeys.LOBBY_PRESENCE_CHANNEL,
      msg => onPresence(LobbyId(msg))
    )

  override def subscribeExpirations(
      onTurnTimeout: (LobbyId, PlayerId) => Unit,
      onDisconnectTimeout: LobbyId => Unit
  ): Future[Subscription] =
    pubSubPort.subscribe(
      ChannelsKeys.TURN_TIMER_KEYSPACE,
      expiredKey =>
        expiredKey.split(':') match
          case Array("timer", lobbyIdStr, playerIdStr) =>
            onTurnTimeout(LobbyId(lobbyIdStr), PlayerId(playerIdStr.toInt))
          case Array("disconnect", lobbyIdStr) =>
            onDisconnectTimeout(LobbyId(lobbyIdStr))
          case _ => ()
    )
