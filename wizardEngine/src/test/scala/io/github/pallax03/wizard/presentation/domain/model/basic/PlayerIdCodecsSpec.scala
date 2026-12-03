package io.github.pallax03.wizard.presentation.domain.model.basic

import io.github.pallax03.wizard.domain.model.basic.*
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*

import org.scalatest.EitherValues.*
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class PlayerIdCodecsSpec extends AnyWordSpec with Matchers:

  import PlayerIdCodecs.given

  "PlayerIdCodecs" should:
    val p1 = PlayerId(1)
    "encode and decode PlayerId correctly" in:
      val jsonString = p1.toJson
      jsonString shouldBe "1"
      jsonString.decodeAs[PlayerId].value shouldBe p1
