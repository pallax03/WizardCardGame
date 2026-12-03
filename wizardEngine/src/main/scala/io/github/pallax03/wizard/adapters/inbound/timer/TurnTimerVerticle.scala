package io.github.pallax03.wizard.adapters.inbound.timer
import io.vertx.core.AbstractVerticle

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.application.ports.outbound.{PubSubPort, TurnTimerPort}
import io.github.pallax03.wizard.application.services.timer.TurnTimerService
import io.github.pallax03.wizard.domain.lobby.{LobbyId, LobbyPlayer}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.presentation.domain.lobby.LobbyPlayerCodecs.given
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*
import io.github.pallax03.wizard.util.FutureSyntax.*

/** Humble Object Vert.x verticle wiring keyspace/PubSub subscriptions to [[TurnTimerService]]. */
class TurnTimerVerticle(
    pubSubPort: PubSubPort,
    turnTimerPort: TurnTimerPort,
    service: TurnTimerService
) extends AbstractVerticle:

  override def start(): Unit =
    turnTimerPort.enableExpirationEvents().fireAndForget("timer keyspace config")

    pubSubPort
      .subscribe(ChannelsKeys.TURN_TIMER_KEYSPACE, handleExpiredKey)
      .fireAndForget("timer keyspace subscribe")
    pubSubPort
      .subscribe(
        ChannelsKeys.TURN_EVENTS_CHANNEL,
        msg =>
          msg
            .decodeAs[LobbyPlayer]
            .foreach(p =>
              service.handleTurnEvent(p.lobbyId, p.playerId).fireAndForget("turn event")
            )
      )
      .fireAndForget("turn events subscribe")
    pubSubPort
      .subscribe(
        ChannelsKeys.LOBBY_PRESENCE_CHANNEL,
        msg => service.handlePresenceEvent(LobbyId(msg)).fireAndForget("lobby presence")
      )
      .fireAndForget("lobby presence subscribe")

  private def handleExpiredKey(expiredKey: String): Unit =
    expiredKey.split(':') match
      case Array("timer", lobbyIdStr, playerIdStr) =>
        service
          .handleTurnTimeout(LobbyId(lobbyIdStr), PlayerId(playerIdStr.toInt))
          .fireAndForget("turn timeout")
      case Array("disconnect", lobbyIdStr) =>
        service.handleDisconnectTimeout(LobbyId(lobbyIdStr)).fireAndForget("disconnect timeout")
      case _ => ()
