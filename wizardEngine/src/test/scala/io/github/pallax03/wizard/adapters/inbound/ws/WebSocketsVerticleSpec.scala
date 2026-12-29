package io.github.pallax03.wizard.adapters.inbound.ws

import sttp.model.StatusCode

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class WebSocketsVerticleSpec extends AnyWordSpec with Matchers:

  "WebSocketsVerticle.closeCodeFor" should:
    "map HTTP error statuses to RFC 6455 private-use 4xxx close codes" in:
      WebSocketsVerticle.closeCodeFor(StatusCode.BadRequest) shouldBe 4400.toShort
      WebSocketsVerticle.closeCodeFor(StatusCode.Unauthorized) shouldBe 4401.toShort
      WebSocketsVerticle.closeCodeFor(StatusCode.NotFound) shouldBe 4404.toShort
      WebSocketsVerticle.closeCodeFor(StatusCode.InternalServerError) shouldBe 4500.toShort

    "produce codes within the RFC 6455 application-defined range 4000..4999" in:
      val statuses = List(
        StatusCode.BadRequest,
        StatusCode.Unauthorized,
        StatusCode.NotFound,
        StatusCode.InternalServerError
      )
      all(statuses.map(WebSocketsVerticle.closeCodeFor(_).toInt)) should (be >= 4000 and be <= 4999)
