package io.github.pallax03.wizard.adapters.inbound.http.routes

import scala.concurrent.Future

import io.github.pallax03.wizard.*
import io.github.pallax03.wizard.adapters.inbound.http.HttpTestDSL
import io.github.pallax03.wizard.application.ports.inbound.GameEnginePort
import io.github.pallax03.wizard.application.services.{AIError, AIService}

import sttp.client4.Backend
import sttp.model.StatusCode

import org.scalatest.Assertion
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class AIRoutesSpec extends AsyncWordSpec with Matchers with HttpTestDSL:

  import adapters.inbound.http.ApiSupport
  import presentation.domain.model.basic.CardCodecs.given
  import presentation.syntax.CodecSyntax.*
  import domain.lobby.*
  import domain.model.basic.*
  import domain.model.basic.bidding.{Bid, Bids, Tricks}
  import domain.model.basic.cards.Card
  import domain.model.basic.gameplay.{Round, Table}
  import domain.model.core.state.{GameState, PlayerCoreState, ServerCoreState}
  import application.ports.outbound.{InMemoryLobbyStatePort, StubAIPort, StubInboundPort}

  "AIRoutes" when:
    val p1 = PlayerId(1)
    val secret = "p1-secret"
    val hintPath = ApiSupport.lobbyHintPath(defaultLobbyId)
    val core = PlayerCoreState.from(
      ServerCoreState
        .initialize(List(p1, PlayerId(2), PlayerId(3)), Round.start)
        .copy(
          hands = handsOf(p1 holds ((Five of Blue) - (Ten of Red))),
          trump = Option(Seven of Green).asTrump
        ),
      p1
    )
    val choosingTrump = GameState.ChoosingTrump(core)
    val lobbyPort = InMemoryLobbyStatePort(
      (human(p1, secret) - bot(PlayerId(2)) - bot(PlayerId(3))).asLobby(LobbyStatus.IN_GAME)
    )

    def withAIRoutes(
        inbound: GameEnginePort,
        trump: Option[Card.Color] = Some(Blue),
        bid: Option[Bid] = Some(1),
        card: Option[Card] = Some(Five of Blue)
    )(test: Backend[Future] ?=> Future[Assertion]): Future[Assertion] =
      withEndpoints(
        AIRoutes(lobbyPort, AIService(StubAIPort(trump, bid, card = card), inbound)).all
      )(test)

    "serving authenticated hint queries" should:
      "return 200 with AI suggestions for each matching phase" in:
        val cases = List(
          ("choose", choosingTrump, """"Blue""""),
          ("bid", GameState.Bidding(core, Bids.empty, p1), "1"),
          (
            "card",
            GameState.Playing(core, Bids.empty, Table.empty, p1, Tricks.empty),
            (Five of Blue).toJson
          )
        )
        Future
          .traverse(cases) { (segment, state, expectedJson) =>
            withAIRoutes(StubInboundPort.returning(state)):
              get(s"$hintPath/$segment", bearer = secret).map: res =>
                res.code shouldBe StatusCode.Ok
                res.body.value shouldBe expectedJson
          }
          .map(_ => succeed)

    "mapping authentication and AI errors" should:
      "return 401 when token is invalid and 404 when game is not found" in:
        withAIRoutes(StubInboundPort()):
          for
            unauth <- get(s"$hintPath/card", bearer = "wrong")
            notFound <- get(s"$hintPath/card", bearer = secret)
          yield
            unauth.code shouldBe StatusCode.Unauthorized
            notFound.code shouldBe StatusCode.NotFound
            notFound.errorBody shouldBe errorJson(LobbyError.GameNotFound)

      "return 400 InvalidPhase or NoHintFound on phase mismatch or empty hint" in:
        for
          _ <- withAIRoutes(StubInboundPort.returning(choosingTrump)):
            get(s"$hintPath/bid", bearer = secret).map: wrongPhase =>
              wrongPhase.code shouldBe StatusCode.BadRequest
              wrongPhase.errorBody shouldBe
                errorJson(LobbyError.IAHintError(AIError.InvalidPhase(choosingTrump).productPrefix))
          res <- withAIRoutes(
            StubInboundPort.returning(
              GameState.Playing(core, Bids.empty, Table.empty, p1, Tricks.empty)
            ),
            card = None
          ):
            get(s"$hintPath/card", bearer = secret).map: noHint =>
              noHint.code shouldBe StatusCode.BadRequest
              noHint.errorBody shouldBe errorJson(
                LobbyError.IAHintError(AIError.NoHintFound.productPrefix)
              )
        yield res
