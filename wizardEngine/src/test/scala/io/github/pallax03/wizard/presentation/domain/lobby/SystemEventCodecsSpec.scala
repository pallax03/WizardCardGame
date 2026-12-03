package io.github.pallax03.wizard.presentation.domain.lobby

import io.github.pallax03.wizard.domain.lobby.{BotTone, SystemEvent}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*

import org.scalatest.EitherValues.*
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class SystemEventCodecsSpec extends AnyWordSpec with Matchers:

  import SystemEventCodecs.given

  "SystemEventCodecs" should:
    "encode and decode SystemEvent without fields backward-compatibly" in:
      val p1 = PlayerId(1)
      val event = SystemEvent.joined(p1)
      val jsonString = event.toJson
      jsonString shouldBe """{"type":"system","playerId":1,"action":"joined"}"""
      jsonString.decodeAs[SystemEvent].value shouldBe event

    "encode configUpdated correctly" in:
      val p1 = PlayerId(1)
      val event = SystemEvent.configUpdated(p1)
      val jsonString = event.toJson
      jsonString shouldBe """{"type":"system","playerId":1,"action":"config_updated"}"""

    "encode and decode botToneChanged with typed BotTone fields" in:
      val event =
        SystemEvent.botToneChanged(PlayerId(2), BotTone.Friendly, BotTone.Toxic, PlayerId(0))
      val jsonString = event.toJson
      jsonString shouldBe """{"type":"system","playerId":2,"action":"bot_tone_changed","fields":{"oldTone":"Friendly","newTone":"Toxic","changedBy":0}}"""
      jsonString.decodeAs[SystemEvent].value shouldBe event
