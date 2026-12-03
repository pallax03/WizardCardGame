package io.github.pallax03.wizard.presentation.http

import io.github.pallax03.wizard.adapters.inbound.http.*
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*

import org.scalatest.EitherValues.*
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class HttpCodecsSpec extends AnyWordSpec with Matchers:

  import HttpCodecs.given
  import LobbyRequestCodecs.given
  import io.github.pallax03.wizard.domain.lobby.{
    BotTone,
    BotsDifficulty,
    GameConfiguration,
    LobbyId,
    LobbyStatus
  }
  import io.github.pallax03.wizard.domain.model.basic.PlayerId

  "HttpCodecs" should:
    "encode and decode AuthLobbyPlayer correctly" in:
      val auth = AuthLobbyPlayer(LobbyId("uuid-1234"), PlayerId(1), Some("secret-xyz"))
      val jsonString = auth.toJson
      jsonString shouldBe """{"lobbyId":"uuid-1234","playerId":1,"secret":"secret-xyz"}"""
      jsonString.decodeAs[AuthLobbyPlayer].value shouldBe auth

  "LobbyRequestCodecs" should:
    "encode and decode JoinLobbyRequest correctly" in:
      val req = JoinLobbyRequest("Alice", None, Some("secret-xyz"))
      val jsonString = req.toJson
      jsonString shouldBe """{"name":"Alice","difficulty":null,"secret":"secret-xyz"}"""
      jsonString.decodeAs[JoinLobbyRequest].value shouldBe req

    "encode and decode UpdateBotToneRequest correctly" in:
      val req = UpdateBotToneRequest(BotTone.Silent)
      val jsonString = req.toJson
      jsonString shouldBe """{"tone":"Silent"}"""
      jsonString.decodeAs[UpdateBotToneRequest].value shouldBe req

    "omit botTone for humans and include botTone/isAfkReplacement for bots" in:
      val humanInfo =
        PublicPlayerInfo(PlayerId(1), "Alice", None, isOnline = true)
      humanInfo.toJson shouldBe """{"id":1,"name":"Alice","difficulty":null,"isOnline":true,"strikes":0,"isAfkReplacement":false}"""
      humanInfo.toJson.decodeAs[PublicPlayerInfo].value shouldBe humanInfo

      val botInfo = PublicPlayerInfo(
        PlayerId(2),
        "Bot-1",
        Some(BotsDifficulty.Hard),
        strikes = 1,
        botTone = Some(BotTone.Toxic),
        isAfkReplacement = true
      )
      val botJson = botInfo.toJson
      botJson shouldBe """{"id":2,"name":"Bot-1","difficulty":"Hard","isOnline":false,"strikes":1,"isAfkReplacement":true,"botTone":"Toxic"}"""
      botJson.decodeAs[PublicPlayerInfo].value shouldBe botInfo

    "decode legacy PublicPlayerInfo JSON without botTone or isAfkReplacement" in:
      val legacyJson = """{"id":1,"name":"Alice","difficulty":null,"isOnline":true,"strikes":0}"""
      legacyJson.decodeAs[PublicPlayerInfo].value shouldBe
        PublicPlayerInfo(PlayerId(1), "Alice", None, isOnline = true)

    "encode and decode LobbyStateResponse correctly" in:
      val player = PublicPlayerInfo(
        PlayerId(1),
        "Alice",
        None,
        isOnline = true,
        strikes = 0,
        botTone = None,
        isAfkReplacement = false
      )
      val state = LobbyStateResponse(
        LobbyId("uuid-1234"),
        LobbyStatus.WAITING,
        List(player),
        GameConfiguration(),
        123456789L
      )
      val jsonString = state.toJson
      jsonString shouldBe """{"lobbyId":"uuid-1234","status":"WAITING","players":[{"id":1,"name":"Alice","difficulty":null,"isOnline":true,"strikes":0,"isAfkReplacement":false}],"configuration":{"timer":30,"maxStrikes":2},"createdAt":123456789}"""
      jsonString.decodeAs[LobbyStateResponse].value shouldBe state
