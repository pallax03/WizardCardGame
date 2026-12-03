package io.github.pallax03.wizard.engine.ports

import scala.concurrent.Future

import io.github.pallax03.wizard.engine.lobby.LobbyId
import io.github.pallax03.wizard.engine.model.basic.PlayerId

/** Outbound port for managing turn and disconnect expiration timers. */
trait TurnTimerPort:
  def enableExpirationEvents(): Future[Unit]
  def armTurnTimer(lobbyId: LobbyId, playerId: PlayerId, ttlSeconds: Int): Future[Unit]
  def armDisconnectTimer(lobbyId: LobbyId, ttlSeconds: Int): Future[Unit]
  def clearDisconnectTimer(lobbyId: LobbyId): Future[Unit]
