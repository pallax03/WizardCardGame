package io.github.pallax03.wizard.presentation.http

import io.circe.generic.semiauto.*
import io.circe.{Decoder, Encoder}

import io.github.pallax03.wizard.adapters.inbound.http.AuthLobbyPlayer
import io.github.pallax03.wizard.presentation.domain.lobby.LobbyCodecs.given
import io.github.pallax03.wizard.presentation.domain.model.basic.PlayerIdCodecs.given

import sttp.tapir.Schema
import sttp.tapir.generic.auto.*

/** Circe codecs and Tapir schema for authenticated lobby player responses ([[AuthLobbyPlayer]]). */
object HttpCodecs:

  given Encoder[AuthLobbyPlayer] = deriveEncoder
  given Decoder[AuthLobbyPlayer] = deriveDecoder

  given Schema[AuthLobbyPlayer] = Schema.derived
