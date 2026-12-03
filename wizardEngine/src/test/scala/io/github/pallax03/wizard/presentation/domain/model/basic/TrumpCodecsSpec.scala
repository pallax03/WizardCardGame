package io.github.pallax03.wizard.presentation.domain.model.basic

import io.github.pallax03.wizard.domain.model.basic.*
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*

import org.scalatest.EitherValues.*
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class TrumpCodecsSpec extends AnyWordSpec with Matchers:

  import cards.Card.*
  import gameplay.Trump
  import TrumpCodecs.given

  "TrumpCodecs" should:
    "encode and decode Trump.Absent correctly" in:
      val trump: Trump = Trump.Absent
      val jsonString = trump.toJson
      jsonString shouldBe """{"type":"Absent"}"""
      jsonString.decodeAs[Trump].value shouldBe trump

    "encode and decode Trump.Jester correctly" in:
      val trump: Trump = Trump(jester)
      val jsonString = trump.toJson
      jsonString shouldBe """{"type":"Jester","card":{"type":"Jester","id":0}}"""
      jsonString.decodeAs[Trump].value shouldBe trump

    "encode and decode Trump.Standard correctly" in:
      val trump: Trump = Trump(Seven of Blue)
      val jsonString = trump.toJson
      jsonString shouldBe """{"type":"Standard","card":{"type":"Standard","color":"Blue","rank":7},"color":"Blue"}"""
      jsonString.decodeAs[Trump].value shouldBe trump

    "encode and decode Trump.WizardUnresolved correctly" in:
      val trump: Trump = Trump(wizard)
      val jsonString = trump.toJson
      jsonString shouldBe """{"type":"WizardUnresolved","card":{"type":"Wizard","id":0}}"""
      jsonString.decodeAs[Trump].value shouldBe trump

    "encode and decode Trump.WizardResolved correctly" in:
      val trump = (Trump(wizard) resolveWizard Color.Green).value
      val jsonString = trump.toJson
      jsonString shouldBe """{"type":"WizardResolved","card":{"type":"Wizard","id":0},"color":"Green"}"""
      jsonString.decodeAs[Trump].value shouldBe trump

    "reject invalid Trump types, missing fields, and malformed JSON" in:
      """{"type":"Unknown"}""".decodeAs[Trump].isLeft shouldBe true
      """{"type":"Standard"}""".decodeAs[Trump].isLeft shouldBe true
      """{"type":"WizardUnresolved"}""".decodeAs[Trump].isLeft shouldBe true
      """{"type":"WizardResolved","card":{"type":"Wizard","id":0}}"""
        .decodeAs[Trump]
        .isLeft shouldBe true
      "{bad".decodeAs[Trump].isLeft shouldBe true
