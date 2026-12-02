package io.github.pallax03.wizard.codecs.engine.model.core

import io.github.pallax03.wizard.codecs.syntax.CodecSyntax.*
import io.github.pallax03.wizard.engine.model.basic.*
import io.github.pallax03.wizard.engine.model.core.GameAction

import org.scalatest.EitherValues.*
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class GameActionCodecsSpec extends AnyWordSpec with Matchers:

  import cards.Card.*
  import GameActionCodecs.given

  "GameActionCodecs" should:
    "encode and decode ResolveTrumpColor correctly" in:
      val action: GameAction = GameAction.ResolveTrumpColor(PlayerId(1), Color.Red)
      val jsonString = action.toJson

      jsonString shouldBe """{"action":"ResolveTrumpColor","playerId":1,"color":"Red"}"""
      jsonString.decodeAs[GameAction].value shouldBe action

    "encode and decode PlaceBid correctly" in:
      val action: GameAction = GameAction.PlaceBid(PlayerId(2), 3)
      val jsonString = action.toJson

      jsonString shouldBe """{"action":"PlaceBid","playerId":2,"bid":3}"""
      jsonString.decodeAs[GameAction].value shouldBe action

    "encode and decode PlayCard correctly" in:
      val action: GameAction = GameAction.PlayCard(PlayerId(1), Seven of Blue)
      val jsonString = action.toJson

      jsonString shouldBe """{"action":"PlayCard","playerId":1,"card":{"type":"Standard","color":"Blue","rank":7}}"""
      jsonString.decodeAs[GameAction].value shouldBe action

    "reject unknown actions, missing fields, invalid nested cards, and malformed JSON" in:
      """{"action":"Unknown","playerId":1}""".decodeAs[GameAction].isLeft shouldBe true
      """{"action":"PlaceBid","playerId":1}""".decodeAs[GameAction].isLeft shouldBe true
      """{"action":"ResolveTrumpColor","playerId":1}""".decodeAs[GameAction].isLeft shouldBe true
      """{"action":"PlayCard","playerId":1,"card":{"type":"Standard","color":"Pink","rank":7}}"""
        .decodeAs[GameAction]
        .isLeft shouldBe true
      "{bad".decodeAs[GameAction].isLeft shouldBe true
