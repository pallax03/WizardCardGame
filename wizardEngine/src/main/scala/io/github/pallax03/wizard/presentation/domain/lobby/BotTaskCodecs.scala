package io.github.pallax03.wizard.presentation.domain.lobby

import io.circe.{Codec, Decoder, Encoder}

import io.github.pallax03.wizard.domain.lobby.BotTask
import io.github.pallax03.wizard.presentation.domain.lobby.LobbyCodecs.given
import io.github.pallax03.wizard.presentation.domain.model.WizardEventsCodecs.given

/** Circe codec for [[BotTask]] payload messages exchanged over Redis Streams. */
object BotTaskCodecs:
  given Codec[BotTask] = Codec.from(
    Decoder.derived[BotTask],
    Encoder.AsObject.derived[BotTask]
  )
