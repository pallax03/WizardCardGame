package io.github.pallax03.wizard.application.ports.outbound

import scala.concurrent.Future

import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.basic.PlayerId

/** Outbound port for managing turn and disconnect expiration timers. */
trait TurnTimerPort:
  def enableExpirationEvents(): Future[Unit]
  def armTurnTimer(lobbyId: LobbyId, playerId: PlayerId, ttlSeconds: Int): Future[Unit]
  def clearTurnTimer(lobbyId: LobbyId, playerId: PlayerId): Future[Unit]
  def armDisconnectTimer(lobbyId: LobbyId, ttlSeconds: Int): Future[Unit]
  def clearDisconnectTimer(lobbyId: LobbyId): Future[Unit]
  def notifyTurn(lobbyId: LobbyId, playerId: PlayerId): Future[Unit]
  def subscribeTurnEvents(onTurn: (LobbyId, PlayerId) => Unit): Future[Subscription]
  def subscribePresenceEvents(onPresence: LobbyId => Unit): Future[Subscription]
  def subscribeExpirations(
      onTurnTimeout: (LobbyId, PlayerId) => Unit,
      onDisconnectTimeout: LobbyId => Unit
  ): Future[Subscription]
