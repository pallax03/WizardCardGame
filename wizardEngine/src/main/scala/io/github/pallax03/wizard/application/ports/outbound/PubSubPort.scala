package io.github.pallax03.wizard.application.ports.outbound

import scala.concurrent.{ExecutionContext, Future}

import io.github.pallax03.wizard.domain.lobby.{ChatMessage, LobbyId}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.events.WizardEvent

/** Handle representing an active topic subscription that can be canceled. */
trait Subscription:
  def cancel(): Future[Unit]

/**
 * Distributed messaging port providing publish/subscribe capabilities across cluster nodes.
 *
 * Implemented via message brokers (such as Redis Pub/Sub) to route game events to
 * interested WebSocket sessions, regardless of which node hosts the client connection.
 */
trait PubSubPort:

  /** Publishes a serialized JSON payload to the specified broker channel. */
  def publish(channel: String, jsonMessage: String): Future[Unit]

  /** Publishes a domain [[WizardEvent]] to the lobby broadcast or player-scoped unicast channel. */
  def publishGameEvent(lobbyId: LobbyId, event: WizardEvent): Future[Unit]

  /** Notifies timer/presence listeners that a player's online status changed in the lobby. */
  def publishPresence(lobbyId: LobbyId): Future[Unit]

  /** Publishes a [[ChatMessage]] to the lobby broadcast or player-scoped unicast channel. */
  def publishChat(lobbyId: LobbyId, msg: ChatMessage): Future[Unit]

  /** Subscribes an event callback to a broker channel, returning a cancellable [[Subscription]]. */
  def subscribe(channel: String, onMessage: String => Unit): Future[Subscription]

  /**
   * Establishes a composite subscription covering both lobby broadcast events
   * and private unicast player events.
   *
   * Canceling the returned [[Subscription]] unsubscribes from both channels simultaneously.
   */
  def subscribePlayer(
      lobbyId: LobbyId,
      playerId: PlayerId,
      onMessage: String => Unit
  )(using ExecutionContext): Future[Subscription]
