package io.github.pallax03.wizard.presentation.domain.model.basic

import io.circe.syntax.*

import io.github.pallax03.wizard.domain.model.basic.cards.*
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class CardCodecsSpec extends AnyWordSpec with Matchers:

  import Card.*
  import CardCodecs.given

  "CardCodecs" should:
    "encode and decode Card.Color correctly" in:
      val color = Color.Red
      val json = color.asJson
      json.as[Color] shouldBe Right(color)

    "encode and decode Card.Rank correctly" in:
      val rank = Rank.Ten
      val json = rank.asJson
      json.as[Rank] shouldBe Right(rank)

    "encode and decode Card.Standard correctly" in:
      val card: Card = Seven of Blue
      val jsonString = card.toJson
      jsonString shouldBe """{"type":"Standard","color":"Blue","rank":7}"""
      jsonString.decodeAs[Card] shouldBe Right(card)

    "encode and decode Card.Wizard correctly" in:
      val card: Card = wizard
      val jsonString = card.toJson
      jsonString shouldBe """{"type":"Wizard","id":0}"""
      jsonString.decodeAs[Card] shouldBe Right(card)

    "encode and decode Card.Jester correctly" in:
      val card: Card = jester
      val jsonString = card.toJson
      jsonString shouldBe """{"type":"Jester","id":0}"""
      jsonString.decodeAs[Card] shouldBe Right(card)

    "reject invalid Card types, colors, ranks, missing fields, and malformed JSON" in:
      """{"type":"Dragon","id":0}""".decodeAs[Card].isLeft shouldBe true
      """{"type":"Standard","color":"Purple","rank":7}""".decodeAs[Card].isLeft shouldBe true
      """{"type":"Standard","color":"Blue","rank":0}""".decodeAs[Card].isLeft shouldBe true
      """{"type":"Standard","color":"Blue","rank":14}""".decodeAs[Card].isLeft shouldBe true
      """{"type":"Standard","color":"Blue"}""".decodeAs[Card].isLeft shouldBe true
      "{bad".decodeAs[Card].isLeft shouldBe true
