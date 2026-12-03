package io.github.pallax03.wizard.presentation.internal

import io.circe.Codec
import io.circe.generic.semiauto.deriveCodec

import io.github.pallax03.wizard.adapters.LobbyPlayer
import io.github.pallax03.wizard.presentation.domain.lobby.LobbyCodecs.given
import io.github.pallax03.wizard.presentation.domain.model.basic.PlayerIdCodecs.given

/** Circe codec for [[LobbyPlayer]] internal turn-event payloads. */
object LobbyPlayerCodecs:
  given Codec[LobbyPlayer] = deriveCodec[LobbyPlayer]
