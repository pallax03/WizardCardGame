package io.github.pallax03.wizard.presentation.domain.model.basic

import io.circe.*
import io.circe.syntax.*

import io.github.pallax03.wizard.domain.model.basic.cards.{Card, SpecialCard}
import io.github.pallax03.wizard.presentation.combinators.DiscriminatedCodecs.*

import sttp.tapir.Schema
import sttp.tapir.generic.Configuration

/** Circe codecs and Tapir schemas for card suits, numeric ranks, and polymorphic [[Card]] models. */
object CardCodecs:

  given Encoder[Card.Color] = Encoder.encodeString.contramap(_.toString)
  given Decoder[Card.Color] =
    Decoder.decodeString.emapTry(s => scala.util.Try(Card.Color.valueOf(s)))

  given Encoder[Card.Rank] = Encoder.encodeInt.contramap(_.value)
  given Decoder[Card.Rank] = Decoder.decodeInt.emap: v =>
    Card.Rank.values.find(_.value == v).toRight(s"Invalid rank value: $v")

  given Encoder[Card] = Encoder.instance:
    case Card.Standard(c, r) =>
      Json.obj("color" -> c.asJson, "rank" -> r.asJson).withTag("type", "Standard")
    case sc: (SpecialCard & Product) =>
      Json.obj("id" -> sc.id.asJson).withTag("type", sc.productPrefix)

  given Decoder[Card] = decodeByTag("type"):
    case "Standard" => Decoder.forProduct2("color", "rank")(Card.Standard.apply)
    case "Wizard"   => Decoder.forProduct1("id")(Card.Wizard.apply)
    case "Jester"   => Decoder.forProduct1("id")(Card.Jester.apply)

  given Schema[Card.Color] = Schema.derivedEnumeration[Card.Color].defaultStringBased
  given Schema[Card.Rank] =
    Schema.schemaForInt.map(v => Card.Rank.values.find(_.value == v))(_.value)

  private given tapirConfig: Configuration = Configuration.default.withDiscriminator("type")
  given Schema[Card.Standard] = Schema.derived
  given Schema[Card.Wizard] = Schema.derived
  given Schema[Card.Jester] = Schema.derived
  given Schema[Card] = Schema.derived
