package io.github.pallax03.wizard.adapters

import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.basic.PlayerId

/** Internal message payload emitted on `TURN_EVENTS_CHANNEL` to arm turn timers. */
final case class LobbyPlayer(lobbyId: LobbyId, playerId: PlayerId)
