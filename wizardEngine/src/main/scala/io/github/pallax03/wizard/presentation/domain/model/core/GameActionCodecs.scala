package io.github.pallax03.wizard.presentation.domain.model.core

import io.circe.*
import io.circe.syntax.*

import io.github.pallax03.wizard.domain.model.core.GameAction
import io.github.pallax03.wizard.presentation.combinators.DiscriminatedCodecs.*
import io.github.pallax03.wizard.presentation.domain.model.basic.CardCodecs.given
import io.github.pallax03.wizard.presentation.domain.model.basic.PlayerIdCodecs.given

/** Circe codecs for sealed [[GameAction]] instances, discriminated by the `"action"` field. */
object GameActionCodecs:
  given Encoder[GameAction] = Encoder.instance: a =>
    val fields = a match
      case GameAction.ResolveTrumpColor(_, color) => "color" -> color.asJson
      case GameAction.PlaceBid(_, bid)            => "bid" -> bid.asJson
      case GameAction.PlayCard(_, card)           => "card" -> card.asJson

    val baseFields = List(
      "action" -> a.productPrefix.asJson,
      "playerId" -> a.playerId.asJson
    )
    Json.obj(baseFields :+ fields*)

  given Decoder[GameAction] = decodeByTag("action"):
    case "ResolveTrumpColor" =>
      Decoder.forProduct2("playerId", "color")(GameAction.ResolveTrumpColor.apply)
    case "PlaceBid" => Decoder.forProduct2("playerId", "bid")(GameAction.PlaceBid.apply)
    case "PlayCard" => Decoder.forProduct2("playerId", "card")(GameAction.PlayCard.apply)
