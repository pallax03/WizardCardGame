package io.github.pallax03.wizard.adapters.inbound.http

import io.github.pallax03.wizard.application.services.AIError
import io.github.pallax03.wizard.domain.lobby.LobbyError
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.core.GameActionError

import sttp.model.StatusCode

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class ApiSupportSpec extends AnyWordSpec with Matchers:

  "ApiSupport" should:
    "map ApiError variants consistently via statusCodeFor" in:
      ApiSupport.statusCodeFor(
        ApiError.Lobby(LobbyError.LobbyNotFound)
      ) shouldBe StatusCode.NotFound
      ApiSupport.statusCodeFor(ApiError.Lobby(LobbyError.GameNotFound)) shouldBe StatusCode.NotFound
      ApiSupport.statusCodeFor(ApiError.Lobby(LobbyError.PlayerNotFound(PlayerId(1)))) shouldBe
        StatusCode.NotFound
      ApiSupport.statusCodeFor(ApiError.Lobby(LobbyError.NotAuthenticated)) shouldBe
        StatusCode.Unauthorized
      ApiSupport.statusCodeFor(ApiError.Lobby(LobbyError.GamePaused)) shouldBe StatusCode.BadRequest
      ApiSupport.statusCodeFor(
        ApiError.ActionRejected(GameActionError.NotYourTurn(PlayerId(1)))
      ) shouldBe
        StatusCode.BadRequest
      ApiSupport.statusCodeFor(ApiError.AIHint(AIError.NoHintFound)) shouldBe StatusCode.BadRequest
      ApiSupport.statusCodeFor(ApiError.Lobby(LobbyError.ConcurrentModification)) shouldBe
        StatusCode.InternalServerError
      ApiSupport.statusCodeFor(ApiError.Internal("INTERNAL_ERROR")) shouldBe
        StatusCode.InternalServerError
