package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.{ExecutionContext, Future}

import cats.syntax.all.*

import io.vertx.redis.client.{Command, Redis, RedisConnection, Request}

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.application.ports.outbound.{PubSubPort, Subscription}
import io.github.pallax03.wizard.domain.lobby.{ChatMessage, LobbyId}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.events.{DestinationScoped, WizardEvent}
import io.github.pallax03.wizard.presentation.domain.model.WizardEventsCodecs.given
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*
import io.github.pallax03.wizard.presentation.ws.WsMessageCodecs.given
import io.github.pallax03.wizard.util.FutureSyntax.*
import io.github.pallax03.wizard.util.{LogContext, WizardLogger}

/**
 * Redis Pub/Sub adapter implementing [[io.github.pallax03.wizard.application.ports.outbound.PubSubPort]].
 *
 * Multiplexes multiple channel subscriptions onto a single dedicated [[RedisConnection]]:
 *  - Demultiplexes incoming Redis 3-element message frames `["message", channel, payload]`
 *    to registered in-memory callbacks.
 *  - Reference-Counts Subscriptions: Issues Redis `UNSUBSCRIBE` only when all local callbacks
 *    for a specific channel have been canceled.
 */
class RedisPubSubAdapter(redis: Redis)(using ExecutionContext) extends PubSubPort:
  private var handlers = Map.empty[String, Set[String => Unit]]

  private lazy val connection: Future[RedisConnection] =
    redis
      .connect()
      .asScala
      .map: conn =>
        conn.handler: resp =>
          if resp.size() == 3 && resp.get(0).toString == "message" then
            handlers
              .getOrElse(resp.get(1).toString, Set.empty)
              .foreach(_(resp.get(2).toString))
        conn

  /** @inheritdoc */
  override def publish(channel: String, jsonMessage: String): Future[Unit] =
    RedisSupport.publish(redis, channel, jsonMessage)

  /** @inheritdoc */
  override def publishGameEvent(lobbyId: LobbyId, event: WizardEvent): Future[Unit] =
    given LogContext = LogContext(lobbyId)
    val jsonMsg = event.toJson
    WizardLogger.debug(s"Outbound event: $jsonMsg")
    val channel = event match
      case scoped: DestinationScoped =>
        ChannelsKeys.pubSubLobbyPlayerChannel(lobbyId, scoped.destinationId)
      case _ =>
        ChannelsKeys.pubSubLobbyChannel(lobbyId)
    publish(channel, jsonMsg)

  /** @inheritdoc */
  override def publishPresence(lobbyId: LobbyId): Future[Unit] =
    publish(ChannelsKeys.LOBBY_PRESENCE_CHANNEL, lobbyId.toString)

  /** @inheritdoc */
  override def publishChat(lobbyId: LobbyId, msg: ChatMessage): Future[Unit] =
    val channel = msg.destinationId.fold(
      ChannelsKeys.pubSubLobbyChannel(lobbyId)
    )(destId => ChannelsKeys.pubSubLobbyPlayerChannel(lobbyId, destId))
    publish(channel, msg.toJson)

  /** @inheritdoc */
  override def subscribe(channel: String, onMessage: String => Unit): Future[Subscription] =
    synchronized:
      handlers = handlers.updatedWith(channel)(prev => Some(prev.getOrElse(Set.empty) + onMessage))
    connection.flatMap: c =>
      c.send(Request.cmd(Command.SUBSCRIBE).arg(channel))
        .asScala
        .map: _ =>
          new Subscription:
            override def cancel(): Future[Unit] =
              val shouldUnsubscribe = synchronized:
                handlers = handlers.updatedWith(channel): prev =>
                  prev.map(_ - onMessage).filter(_.nonEmpty)
                !handlers.contains(channel)
              if shouldUnsubscribe then
                connection.flatMap(conn =>
                  conn.send(Request.cmd(Command.UNSUBSCRIBE).arg(channel)).asScala.void
                )
              else Future.unit

  override def subscribePlayer(
      lobbyId: LobbyId,
      playerId: PlayerId,
      onMessage: String => Unit
  )(using ExecutionContext): Future[Subscription] =
    for
      lobbySub <- subscribe(ChannelsKeys.pubSubLobbyChannel(lobbyId), onMessage)
      playerSub <- subscribe(ChannelsKeys.pubSubLobbyPlayerChannel(lobbyId, playerId), onMessage)
    yield new Subscription:
      override def cancel(): Future[Unit] =
        for
          _ <- lobbySub.cancel()
          _ <- playerSub.cancel()
        yield ()
