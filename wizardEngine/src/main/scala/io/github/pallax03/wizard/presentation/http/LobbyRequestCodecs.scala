package io.github.pallax03.wizard.presentation.http

import io.circe.*
import io.circe.generic.semiauto.*
import io.circe.syntax.*

import io.github.pallax03.wizard.adapters.inbound.http.{
  JoinLobbyRequest,
  LobbyStateResponse,
  PublicPlayerInfo,
  UpdateBotToneRequest
}
import io.github.pallax03.wizard.domain.lobby.{BotTone, BotsDifficulty}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.presentation.domain.lobby.LobbyCodecs.given
import io.github.pallax03.wizard.presentation.domain.model.basic.PlayerIdCodecs.given

import sttp.tapir.Schema
import sttp.tapir.generic.auto.*

/**
 * Circe codecs and Tapir schemas for lobby-specific HTTP request and response DTOs:
 *  - [[JoinLobbyRequest]]: player matchmaking payload.
 *  - [[UpdateBotToneRequest]]: live bot tone update payload.
 *  - [[PublicPlayerInfo]]: sanitized player representation for waiting rooms and dialogue workers.
 *  - [[LobbyStateResponse]]: full public lobby overview.
 */
object LobbyRequestCodecs:
  given Encoder[JoinLobbyRequest] = deriveEncoder
  given Decoder[JoinLobbyRequest] = deriveDecoder
  given Encoder[UpdateBotToneRequest] = deriveEncoder
  given Decoder[UpdateBotToneRequest] = deriveDecoder

  // Omit `botTone` when `None` so humans stay compatible with `@wizard/protocol` optional `botTone`.
  given Encoder[PublicPlayerInfo] = Encoder.instance: info =>
    val base = List(
      "id" -> info.id.asJson,
      "name" -> Json.fromString(info.name),
      "difficulty" -> info.difficulty.asJson,
      "isOnline" -> Json.fromBoolean(info.isOnline),
      "strikes" -> Json.fromInt(info.strikes),
      "isAfkReplacement" -> Json.fromBoolean(info.isAfkReplacement)
    )
    val optTone = info.botTone.map(tone => "botTone" -> tone.asJson).toList
    Json.obj(base ++ optTone*)

  given Decoder[PublicPlayerInfo] = Decoder.instance: c =>
    for
      id <- c.downField("id").as[PlayerId]
      name <- c.downField("name").as[String]
      difficulty <- c.downField("difficulty").as[Option[BotsDifficulty]]
      isOnline <- c.downField("isOnline").as[Boolean]
      strikes <- c.downField("strikes").as[Int]
      botTone <- c.downField("botTone").as[Option[BotTone]].orElse(Right(None))
      isAfkReplacement <- c.downField("isAfkReplacement").as[Option[Boolean]]
    yield PublicPlayerInfo(
      id,
      name,
      difficulty,
      isOnline,
      strikes,
      botTone,
      isAfkReplacement.getOrElse(false)
    )

  given Encoder[LobbyStateResponse] = deriveEncoder
  given Decoder[LobbyStateResponse] = deriveDecoder

  given Schema[JoinLobbyRequest] = Schema.derived
  given Schema[UpdateBotToneRequest] = Schema.derived
  given Schema[PublicPlayerInfo] = Schema.derived
  given Schema[LobbyStateResponse] = Schema.derived
