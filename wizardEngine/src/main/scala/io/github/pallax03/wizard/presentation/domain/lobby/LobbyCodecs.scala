package io.github.pallax03.wizard.presentation.domain.lobby

import scala.util.Try

import io.circe.*
import io.circe.generic.semiauto.*
import io.circe.syntax.*

import io.github.pallax03.wizard.domain.lobby.*
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.presentation.domain.model.basic.PlayerIdCodecs.given

import sttp.tapir.generic.auto.*
import sttp.tapir.{Schema, SchemaType}

/**
 * Circe codecs and Tapir schemas for the Lobby domain model.
 *
 * Provides serialization for lobby identifiers, status enums, player records, game configurations,
 * and lobby snapshots.
 */
object LobbyCodecs:

  given Encoder[LobbyId] = Encoder.encodeString.contramap(_.toString)
  given Decoder[LobbyId] = Decoder.decodeString.emapTry(s => Try(LobbyId(s)))

  given Encoder[LobbyStatus] = Encoder.encodeString.contramap(_.toString)
  given Decoder[LobbyStatus] =
    Decoder.decodeString.emapTry(s => Try(LobbyStatus.valueOf(s)))

  given Encoder[BotsDifficulty] = Encoder.encodeString.contramap(_.toString)
  given Decoder[BotsDifficulty] =
    Decoder.decodeString.emapTry:
      case "Dumb" | "Easy"              => scala.util.Success(BotsDifficulty.Dumb)
      case "Hard" | "Prolog" | "Normal" => scala.util.Success(BotsDifficulty.Hard)
      case "Impossible"                 => scala.util.Success(BotsDifficulty.Impossible)
      case other                        => Try(BotsDifficulty.valueOf(other))

  given Encoder[BotTone] = Encoder.encodeString.contramap(_.toString)
  given Decoder[BotTone] =
    Decoder.decodeString.emapTry(s => Try(BotTone.valueOf(s)))

  given Encoder[BotTonePreset] = Encoder.encodeString.contramap(_.toString)
  given Decoder[BotTonePreset] =
    Decoder.decodeString.emapTry(s => Try(BotTonePreset.valueOf(s)))

  given Encoder[Player] = Encoder.instance: p =>
    val base = List(
      "id" -> p.id.asJson,
      "name" -> Json.fromString(p.name),
      "difficulty" -> p.bot.map(_.difficulty).asJson,
      "isOnline" -> Json.fromBoolean(p.isOnline),
      "strikes" -> Json.fromInt(p.strikes),
      "secret" -> p.secret.asJson
    )
    val optTone = p.bot.map(cfg => "botTone" -> cfg.tone.asJson).toList
    Json.obj(base ++ optTone*)

  given Decoder[Player] = Decoder.instance: c =>
    for
      id <- c.downField("id").as[PlayerId]
      name <- c.downField("name").as[String]
      difficulty <- c.downField("difficulty").as[Option[BotsDifficulty]]
      isOnline <- c.downField("isOnline").as[Boolean]
      strikes <- c.downField("strikes").as[Int]
      secret <- c.downField("secret").as[Option[String]]
      rawTone <- c.downField("botTone").as[Option[BotTone]].orElse(Right(None))
    yield
      val botCfg = difficulty.map: d =>
        val resolvedTone =
          rawTone.getOrElse(if secret.isDefined then BotTone.Toxic else BotTone.Friendly)
        BotConfig(d, resolvedTone)
      Player(id, name, botCfg, isOnline, strikes, secret)

  given Encoder[GameConfiguration] = deriveEncoder
  given Decoder[GameConfiguration] = Decoder.instance: c =>
    for
      timer <- c.downField("timer").as[Int]
      maxStrikes <- c.downField("maxStrikes").as[Int]
      preset <- c.downField("botTonePreset").as[Option[BotTonePreset]]
    yield GameConfiguration(timer, maxStrikes, preset.getOrElse(BotTonePreset.Mixed))

  given Encoder[Lobby] =
    Encoder.forProduct5("lobbyId", "players", "status", "configuration", "createdAt")(l =>
      (l.uuid, l.players, l.status, l.configuration, l.createdAt)
    )
  given Decoder[Lobby] = Decoder.instance: c =>
    for
      uuid <- c.downField("lobbyId").as[LobbyId]
      players <- c.downField("players").as[List[Player]]
      status <- c.downField("status").as[LobbyStatus]
      configuration <- c.downField("configuration").as[GameConfiguration]
      createdAt <- c.downField("createdAt").as[Long].orElse(Right(0L))
    yield Lobby(uuid, players, status, configuration, createdAt)

  given Schema[LobbyId] = Schema.string
  given Schema[LobbyStatus] = Schema.derivedEnumeration[LobbyStatus].defaultStringBased
  given Schema[BotsDifficulty] = Schema.derivedEnumeration[BotsDifficulty].defaultStringBased
  given Schema[BotTone] = Schema.derivedEnumeration[BotTone].defaultStringBased
  given Schema[BotTonePreset] = Schema.derivedEnumeration[BotTonePreset].defaultStringBased
  given Schema[BotConfig] = Schema.derived
  given Schema[Player] = Schema.derived
  given Schema[GameConfiguration] = Schema.derived
  given Schema[Lobby] = Schema.derived
