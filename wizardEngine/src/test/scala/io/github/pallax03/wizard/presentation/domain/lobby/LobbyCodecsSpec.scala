package io.github.pallax03.wizard.presentation.domain.lobby

import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*

import org.scalatest.EitherValues.*
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class LobbyCodecsSpec extends AnyWordSpec with Matchers:

  import LobbyCodecs.given
  import io.github.pallax03.wizard.domain.lobby.*
  import io.github.pallax03.wizard.domain.model.basic.PlayerId

  "LobbyCodecs" should:
    val players = List(
      Player(PlayerId(1), "Alice", None),
      Player(PlayerId(2), "Bot-1", Some(BotConfig(BotsDifficulty.Dumb, BotTone.Friendly)))
    )
    val lobby =
      Lobby(LobbyId("uuid-1234"), players, LobbyStatus.WAITING, GameConfiguration(), 123456789L)

    "encode and decode Lobby correctly" in:
      val jsonString = lobby.toJson
      jsonString shouldBe """{"lobbyId":"uuid-1234","players":[{"id":1,"name":"Alice","difficulty":null,"isOnline":false,"strikes":0,"secret":null},{"id":2,"name":"Bot-1","difficulty":"Dumb","isOnline":false,"strikes":0,"secret":null,"botTone":"Friendly"}],"status":"WAITING","configuration":{"timer":30,"maxStrikes":2,"botTonePreset":"Mixed"},"createdAt":123456789}"""
      jsonString.decodeAs[Lobby].value shouldBe lobby

    "default botTone and botTonePreset cleanly for legacy Redis records" in:
      val legacyJson =
        """{"lobbyId":"uuid-1234","players":[{"id":1,"name":"Bot-1","difficulty":"Dumb","isOnline":false,"strikes":0,"secret":null},{"id":2,"name":"Bob","difficulty":"Hard","isOnline":false,"strikes":2,"secret":"sec-2"}],"status":"IN_GAME","configuration":{"timer":30,"maxStrikes":2}}"""
      val decoded = legacyJson.decodeAs[Lobby].value
      decoded.configuration.botTonePreset shouldBe BotTonePreset.Mixed
      decoded.players match
        case List(nativeBot, afkBob) =>
          nativeBot.bot shouldBe Some(BotConfig(BotsDifficulty.Dumb, BotTone.Friendly))
          afkBob.bot shouldBe Some(BotConfig(BotsDifficulty.Hard, BotTone.Toxic))
          afkBob.isAfkReplacement shouldBe true
        case other => fail(s"Expected 2 decoded players, got $other")

    "reject unknown botTonePreset" in:
      """{"timer":30,"maxStrikes":2,"botTonePreset":"BOGUS"}"""
        .decodeAs[GameConfiguration]
        .isLeft shouldBe true

    "default createdAt to 0 when missing in Lobby JSON" in:
      val jsonWithoutCreatedAt =
        """{"lobbyId":"uuid-1234","players":[],"status":"WAITING","configuration":{"timer":30,"maxStrikes":2}}"""
      jsonWithoutCreatedAt.decodeAs[Lobby].value.createdAt shouldBe 0L

    "reject unknown LobbyStatus, invalid difficulty, missing fields, and malformed JSON" in:
      """{"lobbyId":"uuid-1234","players":[],"status":"BOGUS","configuration":{"timer":30,"maxStrikes":2}}"""
        .decodeAs[Lobby]
        .isLeft shouldBe true
      """{"lobbyId":"uuid-1234","players":[]}""".decodeAs[Lobby].isLeft shouldBe true
      """{"players":[]}""".decodeAs[Lobby].isLeft shouldBe true
      "{bad".decodeAs[Lobby].isLeft shouldBe true
