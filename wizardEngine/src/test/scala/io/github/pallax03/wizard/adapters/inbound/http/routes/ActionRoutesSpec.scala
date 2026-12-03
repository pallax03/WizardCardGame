package io.github.pallax03.wizard.adapters.inbound.http.routes
import scala.concurrent.Future

import io.github.pallax03.wizard.*
import io.github.pallax03.wizard.adapters.inbound.http.{ApiError, HttpTestDSL}

import sttp.client4.Backend
import sttp.model.StatusCode

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec
import org.scalatest.{Assertion, OptionValues}

class ActionRoutesSpec extends AsyncWordSpec with Matchers with OptionValues with HttpTestDSL:

  import adapters.inbound.http.ApiSupport
  import presentation.domain.model.basic.CardCodecs.given
  import domain.lobby.*
  import domain.model.basic.*
  import domain.model.basic.cards.Card
  import domain.model.core.{
    AbortedGameException,
    GameAction,
    GameActionError,
    GameException,
    RecoveredGameException
  }
  import application.ports.{InMemoryLobbyStatePort, StubGameEnginePort}

  "ActionRoutes" when:
    val p1 = PlayerId(1)
    val secret = "p1-secret"
    val lobbyPath = ApiSupport.lobbyPath(defaultLobbyId)
    val activeLobby = (human(p1, secret).withStrikes(2) - bot(PlayerId(2)) - bot(PlayerId(3)))
      .asLobby(LobbyStatus.IN_GAME)

    def withActionRoutes(
        lobby: Lobby = activeLobby,
        actionResult: Either[GameActionError, Unit] = Right(())
    )(
        test: Backend[Future] ?=> (InMemoryLobbyStatePort, StubGameEnginePort) => Future[Assertion]
    ): Future[Assertion] =
      val lobbyPort = InMemoryLobbyStatePort(lobby)
      val inbound = StubGameEnginePort(actionResult = Future.successful(actionResult))
      withEndpoints(ActionRoutes(lobbyPort, inbound).all)(test(lobbyPort, inbound))

    "handling authentication and lobby phase" should:
      "reject unauthenticated requests without invoking GameEnginePort" in:
        withActionRoutes(): (_, inbound) =>
          postJson(s"$lobbyPath/play", Five of Blue, bearer = "bad").map: res =>
            res.code shouldBe StatusCode.Unauthorized
            res.errorBody shouldBe errorJson(ApiError.Lobby(LobbyError.NotAuthenticated))
            inbound.submittedActions shouldBe empty

      "reject moves with GamePaused when lobby is not IN_GAME" in:
        withActionRoutes(lobby = activeLobby.copy(status = LobbyStatus.PAUSED)): (_, inbound) =>
          postJson(s"$lobbyPath/choose", Red: Card.Color, bearer = secret).map: res =>
            res.code shouldBe StatusCode.BadRequest
            res.errorBody shouldBe errorJson(ApiError.Lobby(LobbyError.GamePaused))
            inbound.submittedActions shouldBe empty

    "submitting valid and rejected game actions" should:
      "map GameActionError rejections to 400 without clearing AFK strikes" in:
        withActionRoutes(actionResult = Left(GameActionError.NotYourTurn(PlayerId(2)))):
          (lobbyPort, inbound) =>
            postJson(s"$lobbyPath/place", 1, bearer = secret).map: res =>
              res.code shouldBe StatusCode.BadRequest
              res.errorBody shouldBe errorJson(
                ApiError.ActionRejected(GameActionError.NotYourTurn(PlayerId(2)))
              )
              inbound.submittedActions shouldBe List((defaultLobbyId, GameAction.PlaceBid(p1, 1)))
              lobbyPort.currentLobby(defaultLobbyId).value.players.head.strikes shouldBe 2
              lobbyPort.emittedEvents shouldBe empty

      "submit trump, bid, and card actions and clear AFK strikes on success" in:
        withActionRoutes(): (lobbyPort, inbound) =>
          for
            r1 <- postJson(s"$lobbyPath/choose", Green: Card.Color, bearer = secret)
            r2 <- postJson(s"$lobbyPath/place", 2, bearer = secret)
            r3 <- postJson(s"$lobbyPath/play", Ten of Red, bearer = secret)
          yield
            r1.code shouldBe StatusCode.Ok
            r2.code shouldBe StatusCode.Ok
            r3.code shouldBe StatusCode.Ok
            inbound.submittedActions shouldBe List(
              (defaultLobbyId, GameAction.ResolveTrumpColor(p1, Green)),
              (defaultLobbyId, GameAction.PlaceBid(p1, 2)),
              (defaultLobbyId, GameAction.PlayCard(p1, Ten of Red))
            )
            lobbyPort.currentLobby(defaultLobbyId).value.players.head.strikes shouldBe 0
            lobbyPort.emittedEvents shouldBe List(SystemEvent.strikesUpdated(p1, 0))

    "handling unhandled server and recovery exceptions" should:
      "map recovery, game, and generic exceptions to structured 500 responses" in:
        val cases = List(
          RecoveredGameException(GameException.TableNoWinner) -> "GAME_RECOVERED",
          AbortedGameException(GameException.CorruptedHand(p1)) -> "GAME_ABORTED",
          GameException.TableNoWinner -> "GAME_EXCEPTION",
          new RuntimeException("boom") -> "INTERNAL_ERROR"
        )
        Future
          .traverse(cases) { (ex, expectedCode) =>
            val lobbyPort = InMemoryLobbyStatePort(activeLobby)
            val inbound = StubGameEnginePort(actionResult = Future.failed(ex))
            withEndpoints(ActionRoutes(lobbyPort, inbound).all):
              postJson(s"$lobbyPath/play", Ten of Red, bearer = secret).map: res =>
                res.code shouldBe StatusCode.InternalServerError
                res.errorBody shouldBe errorJson(ApiError.Internal(expectedCode))
          }
          .map(_ => succeed)
