package io.github.pallax03.wizard.presentation.internal

import io.circe.{Codec, Decoder, Encoder}

import io.github.pallax03.wizard.application.ports.outbound.BotTask
import io.github.pallax03.wizard.domain.model.events.InvitationEvent
import io.github.pallax03.wizard.presentation.domain.lobby.LobbyCodecs.given
import io.github.pallax03.wizard.presentation.domain.model.WizardEventsCodecs

/** Circe codec for [[BotTask]] payload messages exchanged over Redis Streams. */
object BotTaskCodecs:
  private given Encoder[InvitationEvent] =
    WizardEventsCodecs.given_Encoder_WizardEvent.contramap(identity)

  private given Decoder[InvitationEvent] =
    WizardEventsCodecs.given_Decoder_WizardEvent.emap:
      case inv: InvitationEvent => Right(inv)
      case other                => Left(s"Expected InvitationEvent in BotTask, got: $other")

  given Codec[BotTask] = Codec.from(
    Decoder.derived[BotTask],
    Encoder.AsObject.derived[BotTask]
  )
