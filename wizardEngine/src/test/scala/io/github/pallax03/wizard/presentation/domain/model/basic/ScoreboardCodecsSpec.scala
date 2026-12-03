package io.github.pallax03.wizard.presentation.domain.model.basic

import io.github.pallax03.wizard.domain.model.basic.*
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*

import org.scalatest.EitherValues.*
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class ScoreboardCodecsSpec extends AnyWordSpec with Matchers:

  import ScoreboardCodecs.given

  "ScoreboardCodecs" should:
    val p1 = PlayerId(1)
    val p2 = PlayerId(2)
    "encode and decode Scoreboard correctly" in:
      val scoreboard = Scoreboard.empty
        .addScore(p1, 1, 20, 0)
        .addScore(p2, 1, -10, 1)
      val jsonString = scoreboard.toJson
      jsonString shouldBe """{"1":[{"round":1,"score":20,"bid":0}],"2":[{"round":1,"score":-10,"bid":1}]}"""
      jsonString.decodeAs[Scoreboard].value shouldBe scoreboard
      Scoreboard.empty.toJson shouldBe "{}"
      "{}".decodeAs[Scoreboard].value shouldBe Scoreboard.empty

    "reject malformed Scoreboard JSON, non-numeric player keys, and missing fields" in:
      "{bad".decodeAs[Scoreboard].isLeft shouldBe true
      """{"abc":[]}""".decodeAs[Scoreboard].isLeft shouldBe true
      """{"1":[{"round":1}]}""".decodeAs[Scoreboard].isLeft shouldBe true
