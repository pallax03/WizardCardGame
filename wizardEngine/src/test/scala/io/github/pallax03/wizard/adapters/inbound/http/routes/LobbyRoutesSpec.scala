package io.github.pallax03.wizard.adapters.inbound.http.routes

import scala.concurrent.Future

import io.github.pallax03.wizard.*
import io.github.pallax03.wizard.adapters.inbound.http.HttpTestDSL

import sttp.client4.Backend
import sttp.model.StatusCode

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec
import org.scalatest.{Assertion, OptionValues}

class LobbyRoutesSpec extends AsyncWordSpec with Matchers with OptionValues with HttpTestDSL:

  import adapters.inbound.http.ApiSupport
  import adapters.inbound.http.*
  import presentation.domain.lobby.LobbyCodecs.given
  import presentation.domain.model.basic.PlayerIdCodecs.given
  import presentation.domain.model.core.state.GameStateCodecs.given
  import presentation.http.HttpCodecs.given
  import presentation.http.LobbyRequestCodecs.given
  import domain.lobby.*
  import domain.model.basic.*
  import domain.model.basic.bidding.Bids
  import domain.model.basic.gameplay.Round
  import domain.model.core.{AbortedGameException, GameException, RecoveredGameException}
  import domain.model.core.state.{GameState, PlayerGameState, ServerCoreState}
  import application.ports.outbound.{InMemoryLobbyStatePort, StubInboundPort}

  "LobbyRoutes" when:
    val aliceId = PlayerId(0)
    val bobId = PlayerId(1)
    val aiId = PlayerId(2)
    val aliceSecret = "alice-secret"
    val alice = human(aliceId, aliceSecret)
    val bob = human(bobId, "bob-secret")
    val ai = bot(aiId)
    val lobbyPath = ApiSupport.lobbyPath(defaultLobbyId)

    def readyLobby(status: LobbyStatus = LobbyStatus.WAITING): Lobby =
      (alice - bob - ai).asLobby(status)

    def withLobbyRoutes(
        lobbies: List[Lobby] = Nil,
        inbound: StubInboundPort = StubInboundPort()
    )(
        test: Backend[Future] ?=> (InMemoryLobbyStatePort, StubInboundPort) => Future[Assertion]
    ): Future[Assertion] =
      val port = InMemoryLobbyStatePort(lobbies*)
      withEndpoints(LobbyRoutes(port, inbound).all)(test(port, inbound))

    "creating and joining a lobby" should:
      "assign a secret to humans and keep bot secret empty" in:
        withLobbyRoutes(): (lobbyPort, _) =>
          for
            createRes <- postJson(ApiSupport.LobbiesBasePath, JoinLobbyRequest("Alice", None))
            created = createRes.bodyAs[AuthLobbyPlayer]
            joinRes <- postJson(
              ApiSupport.lobbyPath(created.lobbyId),
              JoinLobbyRequest("Bot", Some(BotsDifficulty.Dumb), Some("ignored"))
            )
          yield
            created.playerId shouldBe aliceId
            created.secret shouldBe defined
            joinRes.bodyAs[AuthLobbyPlayer].secret shouldBe None
            lobbyPort.currentLobby(created.lobbyId).value.players should have size 2

      "return sanitized lobby info with botTone and isAfkReplacement, or 404 when missing" in:
        val afkBob = bob.replaceWithABot()
        withLobbyRoutes(List((alice - afkBob - ai).asLobby())): (_, _) =>
          for
            okRes <- get(lobbyPath)
            notFoundRes <- get(ApiSupport.lobbyPath("unknown"))
          yield
            val byId = okRes.bodyAs[LobbyStateResponse].players.map(p => p.id -> p).toMap
            byId.keySet shouldBe Set(aliceId, bobId, aiId)
            byId(aliceId) shouldBe PublicPlayerInfo(aliceId, alice.name, None, isOnline = true)
            byId(bobId) shouldBe PublicPlayerInfo(
              bobId,
              bob.name,
              Some(BotsDifficulty.Hard),
              isOnline = false,
              botTone = Some(BotTone.Toxic),
              isAfkReplacement = true
            )
            byId(aiId) shouldBe PublicPlayerInfo(
              aiId,
              ai.name,
              Some(BotsDifficulty.Dumb),
              botTone = Some(BotTone.Friendly)
            )
            notFoundRes.code shouldBe StatusCode.NotFound

    "updating per-bot tone" should:
      "enforce auth, validate bot seat, update live in WAITING/IN_GAME, and avoid duplicate events" in:
        withLobbyRoutes(List(readyLobby(LobbyStatus.IN_GAME))): (lobbyPort, _) =>
          val tonePath = s"$lobbyPath/bots/${aiId.toInt}/tone"
          val missingId = PlayerId(99)
          for
            rUnauth <- patchJson(tonePath, UpdateBotToneRequest(BotTone.Toxic), bearer = "wrong")
            rMissing <- patchJson(
              s"$lobbyPath/bots/${missingId.toInt}/tone",
              UpdateBotToneRequest(BotTone.Toxic),
              bearer = aliceSecret
            )
            rHuman <- patchJson(
              s"$lobbyPath/bots/${bobId.toInt}/tone",
              UpdateBotToneRequest(BotTone.Toxic),
              bearer = aliceSecret
            )
            res <- patchJson(tonePath, UpdateBotToneRequest(BotTone.Toxic), bearer = aliceSecret)
            dupRes <- patchJson(tonePath, UpdateBotToneRequest(BotTone.Toxic), bearer = aliceSecret)
          yield
            rUnauth.code shouldBe StatusCode.Unauthorized
            rMissing.code shouldBe StatusCode.NotFound
            rHuman.code shouldBe StatusCode.BadRequest
            res.code shouldBe StatusCode.Ok
            res.bodyAs[PublicPlayerInfo].botTone shouldBe Some(BotTone.Toxic)
            lobbyPort.emittedEvents shouldBe List(
              SystemEvent.botToneChanged(aiId, BotTone.Friendly, BotTone.Toxic, aliceId)
            )
            dupRes.code shouldBe StatusCode.Ok
            lobbyPort.emittedEvents should have size 1

    "starting, pausing, and returning from a game" should:
      "reject unauthenticated start and distinguish fresh start vs paused resume" in:
        withLobbyRoutes(List(readyLobby())): (lobbyPort, inbound) =>
          for
            rUnauth <- post(s"$lobbyPath/start", bearer = "wrong-token")
            rStart <- post(s"$lobbyPath/start", bearer = aliceSecret)
            rPause <- post(s"$lobbyPath/pause", bearer = aliceSecret)
            rResume <- post(s"$lobbyPath/start", bearer = aliceSecret)
            rBadReturn <- post(s"$lobbyPath/return", bearer = aliceSecret)
            rPause2 <- post(s"$lobbyPath/pause", bearer = aliceSecret)
            rReturn <- post(s"$lobbyPath/return", bearer = aliceSecret)
          yield
            rUnauth.code shouldBe StatusCode.Unauthorized
            rStart.code shouldBe StatusCode.Ok
            inbound.startedGames should have size 1
            rPause.code shouldBe StatusCode.Ok
            rResume.code shouldBe StatusCode.Ok
            inbound.resumedGames shouldBe List(defaultLobbyId)
            rBadReturn.code shouldBe StatusCode.BadRequest
            rPause2.code shouldBe StatusCode.Ok
            rReturn.code shouldBe StatusCode.Ok
            inbound.deletedGames shouldBe List(defaultLobbyId)
            lobbyPort.currentLobby(defaultLobbyId).value.status shouldBe LobbyStatus.WAITING

    "updating configuration and removing players" should:
      "validate configuration bounds and persist valid configs" in:
        withLobbyRoutes(List((alice - bob).asLobby())): (lobbyPort, _) =>
          for
            rBad <- postJson(
              s"$lobbyPath/configuration",
              GameConfiguration(timer = 10),
              bearer = aliceSecret
            )
            rOk <- postJson(
              s"$lobbyPath/configuration",
              GameConfiguration(timer = 45, maxStrikes = 3),
              bearer = aliceSecret
            )
          yield
            rBad.code shouldBe StatusCode.BadRequest
            rOk.code shouldBe StatusCode.Ok
            lobbyPort.currentLobby(defaultLobbyId).value.configuration shouldBe GameConfiguration(
              45,
              3
            )

      "delete empty waiting lobbies and block removal once in game" in:
        for
          _ <- withLobbyRoutes(List((alice - ai).asLobby())): (lobbyPort, _) =>
            deleteJson(lobbyPath, aliceId, bearer = aliceSecret).map: res =>
              res.code shouldBe StatusCode.NoContent
              lobbyPort.currentLobby(defaultLobbyId) shouldBe None
          res <- withLobbyRoutes(List(readyLobby(LobbyStatus.IN_GAME))): (_, _) =>
            deleteJson(lobbyPath, aliceId, bearer = aliceSecret).map: r =>
              r.code shouldBe StatusCode.BadRequest
        yield res

    "fetching player game state" should:
      "reconcile missing engine state back to WAITING and return 404" in:
        withLobbyRoutes(List(readyLobby(LobbyStatus.IN_GAME))): (lobbyPort, _) =>
          get(s"$lobbyPath/game", bearer = aliceSecret).map: res =>
            res.code shouldBe StatusCode.NotFound
            lobbyPort.currentLobby(defaultLobbyId).value.status shouldBe LobbyStatus.WAITING

      "return PlayerGameState when game exists" in:
        val expectedState = PlayerGameState.from(
          GameState.Bidding(
            ServerCoreState
              .initialize(List(aliceId, bobId, aiId), Round.start)
              .copy(hands = handsOf(aliceId holds (Two of Blue))),
            Bids.empty,
            aliceId
          ),
          aliceId
        )
        withLobbyRoutes(
          List(readyLobby(LobbyStatus.IN_GAME)),
          StubInboundPort.returning(expectedState)
        ): (_, _) =>
          get(s"$lobbyPath/game", bearer = aliceSecret).map: res =>
            res.code shouldBe StatusCode.Ok
            res.bodyAs[PlayerGameState] shouldBe expectedState

      "keep lobby IN_GAME and return 500 GAME_RECOVERED when state is recovered from checkpoint" in:
        withLobbyRoutes(
          List(readyLobby(LobbyStatus.IN_GAME)),
          StubInboundPort.failing(RecoveredGameException(GameException.TableNoWinner))
        ): (lobbyPort, _) =>
          get(s"$lobbyPath/game", bearer = aliceSecret).map: res =>
            res.code shouldBe StatusCode.InternalServerError
            res.errorBody shouldBe errorJson(LobbyError.InternalServerError("GAME_RECOVERED"))
            lobbyPort.currentLobby(defaultLobbyId).value.status shouldBe LobbyStatus.IN_GAME

      "reconcile lobby to WAITING and return 500 GAME_ABORTED when recovery aborts the game" in:
        withLobbyRoutes(
          List(readyLobby(LobbyStatus.IN_GAME)),
          StubInboundPort.failing(AbortedGameException(GameException.CorruptedState("bad")))
        ): (lobbyPort, _) =>
          get(s"$lobbyPath/game", bearer = aliceSecret).map: res =>
            res.code shouldBe StatusCode.InternalServerError
            res.errorBody shouldBe errorJson(LobbyError.InternalServerError("GAME_ABORTED"))
            lobbyPort.currentLobby(defaultLobbyId).value.status shouldBe LobbyStatus.WAITING
