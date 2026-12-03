package io.github.pallax03.wizard.application.ports.outbound

import scala.concurrent.Future

import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.events.WizardEvent

/**
 * Secondary driven port in the hexagonal architecture for external event dissemination.
 *
 * Dispatches domain [[WizardEvent]] sequences emitted by the game engine during state
 * transitions to external infrastructure adapters (Redis Pub/Sub, WebSocket broadcasters).
 */
trait GameEventPort:

  /**
   * Publishes domain events to external listeners.
   *
   * Handles routing for both broadcast events ([[io.github.pallax03.wizard.domain.model.events.WizardEvent.PlayerScoped]])
   * and private unicast events ([[io.github.pallax03.wizard.domain.model.events.WizardEvent.DestinationScoped]]).
   */
  def publish(lobbyId: LobbyId, events: WizardEvent*): Future[Unit]
