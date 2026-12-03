package io.github.pallax03.wizard.presentation.domain.lobby

import io.circe.Codec
import io.circe.generic.semiauto.deriveCodec

import io.github.pallax03.wizard.domain.lobby.LobbyPlayer
import io.github.pallax03.wizard.presentation.domain.lobby.LobbyCodecs.given
import io.github.pallax03.wizard.presentation.domain.model.basic.PlayerIdCodecs.given

/** Circe codec for [[LobbyPlayer]] entities stored in distributed lobby state. */
object LobbyPlayerCodecs:
  given Codec[LobbyPlayer] = deriveCodec[LobbyPlayer]
