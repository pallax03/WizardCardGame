package io.github.pallax03.wizard.presentation.domain.model.basic

import io.circe.*
import io.circe.syntax.*

import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.basic.gameplay.Trump
import io.github.pallax03.wizard.presentation.combinators.DiscriminatedCodecs.*

import sttp.tapir.Schema
import sttp.tapir.generic.Configuration
import sttp.tapir.generic.auto.*

/** Circe codecs and Tapir schema for [[Trump]] round states, discriminated by type name. */
object TrumpCodecs:
  import CardCodecs.given

  given Encoder[Trump] = Encoder.instance: t =>
    val fields = List(
      t.card.map(c => "card" -> c.asJson),
      t.effectiveColor.map(col => "color" -> col.asJson)
    ).flatten
    Json.obj(fields*).withTag("type", t.productPrefix)

  given Decoder[Trump] = decodeByTag("type"):
    case "Absent" => Decoder.const(Trump.Absent)
    case "WizardResolved" =>
      Decoder.instance: cursor =>
        for
          card <- cursor.downField("card").as[Card]
          color <- cursor.downField("color").as[Card.Color]
          wiz <- card match
            case w: Card.Wizard => Right(w)
            case _ => Left(DecodingFailure("Wizard expected for WizardResolved", cursor.history))
        yield Trump.WizardResolved(wiz, color)
    case "Jester" | "Standard" | "WizardUnresolved" => Decoder.forProduct1("card")(Trump.apply)

  private given Configuration = Configuration.default.withDiscriminator("type")
  given Schema[Trump] = Schema.derived
