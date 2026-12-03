package io.github.pallax03.wizard.adapters.inbound.ws

import io.github.pallax03.wizard.domain.lobby.{ChatMessage, SystemEvent}
import io.github.pallax03.wizard.domain.model.events.WizardEvent

/** Union of all server-to-client messages streamed on the lobby WebSocket channel. */
enum WsServerMessage:
  case Domain(event: WizardEvent)
  case System(system: SystemEvent)
  case Chat(chat: ChatMessage)
