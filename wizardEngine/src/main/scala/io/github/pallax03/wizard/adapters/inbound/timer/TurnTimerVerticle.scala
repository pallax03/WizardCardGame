package io.github.pallax03.wizard.adapters.inbound.timer

import io.vertx.core.AbstractVerticle

import io.github.pallax03.wizard.application.ports.outbound.TurnTimerPort
import io.github.pallax03.wizard.application.services.TurnTimerService
import io.github.pallax03.wizard.util.FutureSyntax.*

/** Humble Object Vert.x verticle wiring [[TurnTimerPort]] subscriptions to [[TurnTimerService]]. */
class TurnTimerVerticle(
    turnTimerPort: TurnTimerPort,
    service: TurnTimerService
) extends AbstractVerticle:

  override def start(): Unit =
    turnTimerPort.enableExpirationEvents().fireAndForget("timer keyspace config")

    turnTimerPort
      .subscribeExpirations(
        (lobbyId, playerId) =>
          service.handleTurnTimeout(lobbyId, playerId).fireAndForget("turn timeout"),
        lobbyId => service.handleDisconnectTimeout(lobbyId).fireAndForget("disconnect timeout")
      )
      .fireAndForget("timer keyspace subscribe")

    turnTimerPort
      .subscribeTurnEvents((lobbyId, playerId) =>
        service.handleTurnEvent(lobbyId, playerId).fireAndForget("turn event")
      )
      .fireAndForget("turn events subscribe")

    turnTimerPort
      .subscribePresenceEvents(lobbyId =>
        service.handlePresenceEvent(lobbyId).fireAndForget("lobby presence")
      )
      .fireAndForget("lobby presence subscribe")
