package io.github.pallax03.wizard.application.services

import scala.concurrent.Future

import io.github.pallax03.wizard.application.ports.{InMemoryLobbyStatePort, StubGameEnginePort}
import io.github.pallax03.wizard.domain.lobby.*
import io.github.pallax03.wizard.domain.model.basic.*
import io.github.pallax03.wizard.domain.model.basic.gameplay.Round
import io.github.pallax03.wizard.domain.model.core.state.{
  GameState,
  PlayerCoreState,
  ServerCoreState
}
import io.github.pallax03.wizard.domain.model.core.{AbortedGameException, GameException}

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec
import org.scalatest.{EitherValues, OptionValues}

class LobbyServiceSpec extends AsyncWordSpec with Matchers with EitherValues with OptionValues:

  "LobbyService" when:
    val p1 = PlayerId(0)
    val p2 = PlayerId(1)
    val p3 = PlayerId(2)
    val secret = "p1-secret"
    val core = PlayerCoreState.from(
      ServerCoreState
        .initialize(List(p1, p2, p3), Round.start)
        .copy(hands = handsOf(p1 holds (One of Red))),
      p1
    )
    val state = GameState.ChoosingTrump(core)

    "getting player game state" should:
      "return PlayerGameState when game exists" in:
        val lobby = (human(p1, secret) - bot(p2) - bot(p3)).asLobby(LobbyStatus.IN_GAME)
        val service =
          LobbyService(InMemoryLobbyStatePort(lobby), StubGameEnginePort.returning(state))
        service.getPlayerGame(defaultLobbyId, secret).map(_.value shouldBe state)

      "reconcile missing engine state back to WAITING and return GameNotFound" in:
        val lobby = (human(p1, secret) - bot(p2) - bot(p3)).asLobby(LobbyStatus.IN_GAME)
        val lobbyPort = InMemoryLobbyStatePort(lobby)
        val service = LobbyService(lobbyPort, StubGameEnginePort())

        service
          .getPlayerGame(defaultLobbyId, secret)
          .map: res =>
            res shouldBe Left(LobbyError.GameNotFound)
            lobbyPort.currentLobby(defaultLobbyId).value.status shouldBe LobbyStatus.WAITING

      "reconcile lobby to WAITING when recovery aborts the game" in:
        val lobby = (human(p1, secret) - bot(p2) - bot(p3)).asLobby(LobbyStatus.IN_GAME)
        val lobbyPort = InMemoryLobbyStatePort(lobby)
        val service = LobbyService(
          lobbyPort,
          StubGameEnginePort.failing(AbortedGameException(GameException.CorruptedState("bad")))
        )

        recoverToSucceededIf[AbortedGameException](
          service.getPlayerGame(defaultLobbyId, secret)
        ).map: _ =>
          lobbyPort.currentLobby(defaultLobbyId).value.status shouldBe LobbyStatus.WAITING

    "starting or resuming a game" should:
      "start a fresh game from WAITING and resume from PAUSED" in:
        val waiting = (human(p1, secret) - bot(p2) - bot(p3)).asLobby(LobbyStatus.WAITING)
        val paused = waiting.copy(status = LobbyStatus.PAUSED)
        val inbound1 = StubGameEnginePort()
        val inbound2 = StubGameEnginePort()

        for
          r1 <- LobbyService(InMemoryLobbyStatePort(waiting), inbound1)
            .startOrResumeGame(defaultLobbyId, secret)
          r2 <- LobbyService(InMemoryLobbyStatePort(paused), inbound2)
            .startOrResumeGame(defaultLobbyId, secret)
        yield
          r1 shouldBe Right(())
          r2 shouldBe Right(())
          inbound1.startedGames shouldBe List((defaultLobbyId, List(p1, p2, p3)))
          inbound2.resumedGames shouldBe List(defaultLobbyId)

    "returning to lobby and removing players" should:
      "delete game on returnToLobby and delete empty waiting lobby on removePlayer" in:
        val finished = (human(p1, secret) - bot(p2) - bot(p3)).asLobby(LobbyStatus.FINISHED)
        val waiting = (human(p1, secret) - bot(p2) - bot(p3)).asLobby(LobbyStatus.WAITING)
        val inbound = StubGameEnginePort()
        val waitingPort = InMemoryLobbyStatePort(waiting)

        for
          r1 <- LobbyService(InMemoryLobbyStatePort(finished), inbound)
            .returnToLobby(defaultLobbyId, secret)
          r2 <- LobbyService(waitingPort, inbound).removePlayer(defaultLobbyId, secret, p1)
        yield
          r1 shouldBe Right(())
          r2 shouldBe Right(())
          inbound.deletedGames shouldBe List(defaultLobbyId)
          waitingPort.currentLobby(defaultLobbyId) shouldBe None

    "managing players, lobby info, pause, configuration, and bot tone" should:
      "assign a secret to humans and keep bot secret empty on addPlayer" in:
        val lobbyPort = InMemoryLobbyStatePort()
        val service = LobbyService(lobbyPort, StubGameEnginePort())

        for
          h <- service.addPlayer(defaultLobbyId, "Alice", None, None)
          b <- service.addPlayer(defaultLobbyId, "Bot", Some(BotsDifficulty.Hard), Some("ignored"))
          fetched <- service.getLobby(defaultLobbyId)
        yield
          h.value.secret shouldBe defined
          b.value.secret shouldBe None
          fetched.value.players should have size 2

      "pause game, update configuration, and update bot tone with idempotent event emission" in:
        val lobby = (human(p1, secret) - bot(p2) - bot(p3)).asLobby(LobbyStatus.IN_GAME)
        val waiting = lobby.copy(status = LobbyStatus.WAITING)
        val inGamePort = InMemoryLobbyStatePort(lobby)
        val waitingPort = InMemoryLobbyStatePort(waiting)

        for
          paused <- LobbyService(inGamePort, StubGameEnginePort()).pauseGame(defaultLobbyId, secret)
          cfg <- LobbyService(waitingPort, StubGameEnginePort())
            .updateConfiguration(defaultLobbyId, secret, GameConfiguration(timer = 45))
          t1 <- LobbyService(inGamePort, StubGameEnginePort())
            .updateBotTone(defaultLobbyId, secret, p2, BotTone.Silent)
          t2 <- LobbyService(inGamePort, StubGameEnginePort())
            .updateBotTone(defaultLobbyId, secret, p2, BotTone.Silent)
        yield
          paused shouldBe Right(())
          cfg shouldBe Right(GameConfiguration(timer = 45))
          t1.value.bot.value.tone shouldBe BotTone.Silent
          t2.value.bot.value.tone shouldBe BotTone.Silent
          inGamePort.emittedEvents should have size 2
