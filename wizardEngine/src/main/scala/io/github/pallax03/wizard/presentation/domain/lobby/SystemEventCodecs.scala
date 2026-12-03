package io.github.pallax03.wizard.presentation.domain.lobby

import io.circe.*
import io.circe.generic.semiauto.*
import io.circe.syntax.*

import io.github.pallax03.wizard.domain.lobby.{BotToneChangedFields, SystemEvent}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.presentation.domain.lobby.LobbyCodecs.given
import io.github.pallax03.wizard.presentation.domain.model.basic.PlayerIdCodecs.given

import sttp.tapir.Schema
import sttp.tapir.generic.auto.*

/** Circe codecs and Tapir schema for [[SystemEvent]] notifications (lobby lifecycle, presence, bot tone changes). */
object SystemEventCodecs:
  given Encoder[BotToneChangedFields] = deriveEncoder
  given Decoder[BotToneChangedFields] = deriveDecoder
  given Schema[BotToneChangedFields] = Schema.derived

  given Encoder[SystemEvent] = Encoder.instance: ev =>
    val base = List(
      "type" -> Json.fromString("system"),
      "playerId" -> ev.playerId.asJson,
      "action" -> Json.fromString(ev.action)
    )
    val optFields = ev.fields.map(f => "fields" -> f.asJson).toList
    Json.obj(base ++ optFields*)

  given Decoder[SystemEvent] = Decoder.instance: c =>
    for
      _ <- c
        .downField("type")
        .as[String]
        .filterOrElse(_ == "system", DecodingFailure("Expected type 'system'", c.history))
      playerId <- c.downField("playerId").as[PlayerId]
      action <- c.downField("action").as[String]
      fields <- c.downField("fields").as[Option[BotToneChangedFields]]
    yield SystemEvent(playerId, action, fields)

  given Schema[SystemEvent] = Schema.derived
