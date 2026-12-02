package io.github.pallax03.wizard.application.web

import io.github.pallax03.wizard.engine.lobby.LobbyError
import io.github.pallax03.wizard.engine.model.basic.PlayerId

import sttp.model.StatusCode

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class TestApiSupport extends AnyWordSpec with Matchers:

  "ApiSupport" should:
    "map LobbyError variants consistently via statusCodeFor" in:
      ApiSupport.statusCodeFor(LobbyError.LobbyNotFound) shouldBe StatusCode.NotFound
      ApiSupport.statusCodeFor(LobbyError.GameNotFound) shouldBe StatusCode.NotFound
      ApiSupport.statusCodeFor(LobbyError.PlayerNotFound(PlayerId(1))) shouldBe StatusCode.NotFound
      ApiSupport.statusCodeFor(LobbyError.NotAuthenticated) shouldBe StatusCode.Unauthorized
      ApiSupport.statusCodeFor(LobbyError.GamePaused) shouldBe StatusCode.BadRequest
      ApiSupport.statusCodeFor(LobbyError.InternalServerError("INTERNAL_ERROR")) shouldBe
        StatusCode.InternalServerError
