package io.github.pallax03.wizard.presentation.internal

import io.github.pallax03.wizard.adapters.LobbyPlayer
import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*

import org.scalatest.EitherValues.*
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class LobbyPlayerCodecsSpec extends AnyWordSpec with Matchers:

  import LobbyPlayerCodecs.given

  "LobbyPlayerCodecs" should:
    "encode and decode LobbyPlayer correctly" in:
      val lobbyPlayer = LobbyPlayer(LobbyId("uuid-1234"), PlayerId(1))
      val jsonString = lobbyPlayer.toJson
      jsonString shouldBe """{"lobbyId":"uuid-1234","playerId":1}"""
      jsonString.decodeAs[LobbyPlayer].value shouldBe lobbyPlayer
