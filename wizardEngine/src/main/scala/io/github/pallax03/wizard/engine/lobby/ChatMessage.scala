package io.github.pallax03.wizard.engine.lobby

import io.github.pallax03.wizard.engine.model.basic.PlayerId

/** Bidirectional chat message exchanged over the lobby WebSocket channel. */
case class ChatMessage(
    playerId: PlayerId,
    text: String,
    destinationId: Option[PlayerId] = None,
    timestamp: Option[String] = None,
    `type`: String = "message"
)
