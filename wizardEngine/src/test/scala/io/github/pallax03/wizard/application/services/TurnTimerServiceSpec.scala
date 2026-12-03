package io.github.pallax03.wizard.application.services

import io.github.pallax03.wizard.application.ports.{
  InMemoryLobbyStatePort,
  InMemoryTurnTimerPort,
  StubGameEnginePort
}
import io.github.pallax03.wizard.application.services.TurnTimerService
import io.github.pallax03.wizard.domain.lobby.*
import io.github.pallax03.wizard.domain.model.basic.PlayerId

import org.scalatest.OptionValues
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class TurnTimerServiceSpec extends AsyncWordSpec with Matchers with OptionValues:

  "TurnTimerService" when:
    val humanId = PlayerId(0)
    val botId = PlayerId(1)
    val otherBotId = PlayerId(2)

    def createHarness(
        lobby: Lobby
    ): (
        TurnTimerService,
        InMemoryTurnTimerPort,
        StubGameEnginePort,
        InMemoryLobbyStatePort
    ) =
      val timerPort = InMemoryTurnTimerPort()
      val inbound = StubGameEnginePort()
      val lobbyPort = InMemoryLobbyStatePort(lobby)
      val service = TurnTimerService(timerPort, inbound, lobbyPort)
      (service, timerPort, inbound, lobbyPort)

    "arming turn timers" should:
      "use the dedicated 12s timeout for bots regardless of lobby timer configuration" in:
        val lobby = (human(humanId) - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.IN_GAME)
          .copy(configuration = GameConfiguration(timer = 90))
        val (service, timerPort, _, _) = createHarness(lobby)

        service
          .handleTurnEvent(defaultLobbyId, botId)
          .map: _ =>
            timerPort.armedTurnTimers shouldBe List(
              (defaultLobbyId, botId, GameConfiguration.BOT_TURN_TIMEOUT_SECONDS)
            )

      "use the dedicated 12s timeout for AFK-replaced human seats" in:
        val replaced = human(humanId).replaceWithABot()
        val lobby = (replaced - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.IN_GAME)
          .copy(configuration = GameConfiguration(timer = 60))
        val (service, timerPort, _, _) = createHarness(lobby)

        service
          .handleTurnEvent(defaultLobbyId, humanId)
          .map: _ =>
            timerPort.armedTurnTimers shouldBe List(
              (defaultLobbyId, humanId, GameConfiguration.BOT_TURN_TIMEOUT_SECONDS)
            )

      "apply strike-decayed TTL for active human players" in:
        val lobby = (human(humanId).withStrikes(1) - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.IN_GAME)
          .copy(configuration = GameConfiguration())
        val (service, timerPort, _, _) = createHarness(lobby)

        service
          .handleTurnEvent(defaultLobbyId, humanId)
          .map: _ =>
            timerPort.armedTurnTimers shouldBe List((defaultLobbyId, humanId, 16))

      "ignore events for paused lobbies or unknown players" in:
        val pausedLobby = (human(humanId) - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.PAUSED)
        val (pausedService, pausedTimer, _, _) = createHarness(pausedLobby)
        val activeLobby = (human(humanId) - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.IN_GAME)
        val (activeService, activeTimer, _, _) = createHarness(activeLobby)

        for
          _ <- pausedService.handleTurnEvent(defaultLobbyId, botId)
          _ <- activeService.handleTurnEvent(defaultLobbyId, PlayerId(99))
        yield
          pausedTimer.armedTurnTimers shouldBe empty
          activeTimer.armedTurnTimers shouldBe empty

    "handling turn expiration" should:
      "force a fallback action for bots without incrementing strikes or emitting offline events" in:
        val lobby = (human(humanId) - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.IN_GAME)
        val (service, _, inbound, lobbyPort) = createHarness(lobby)

        service
          .handleTurnTimeout(defaultLobbyId, botId)
          .map: _ =>
            inbound.forcedFallbacks shouldBe List((defaultLobbyId, botId))
            lobbyPort
              .currentLobby(defaultLobbyId)
              .value
              .players
              .find(_.id == botId)
              .value
              .strikes shouldBe 0

      "increment strikes and force fallback for humans below maxStrikes" in:
        val lobby = (human(humanId) - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.IN_GAME)
          .copy(configuration = GameConfiguration())
        val (service, _, inbound, lobbyPort) = createHarness(lobby)

        service
          .handleTurnTimeout(defaultLobbyId, humanId)
          .map: _ =>
            inbound.forcedFallbacks shouldBe List((defaultLobbyId, humanId))
            val updatedHuman =
              lobbyPort.currentLobby(defaultLobbyId).value.players.find(_.id == humanId).value
            updatedHuman.strikes shouldBe 1
            updatedHuman.isOnline shouldBe true

      "mark humans offline and emit SystemEvent.offline when maxStrikes is reached" in:
        val lobby = (human(humanId).withStrikes(1) - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.IN_GAME)
          .copy(configuration = GameConfiguration())
        val (service, timerPort, inbound, lobbyPort) = createHarness(lobby)

        service
          .handleTurnTimeout(defaultLobbyId, humanId)
          .map: _ =>
            inbound.forcedFallbacks shouldBe empty
            lobbyPort.emittedEvents should contain(SystemEvent.offline(humanId))
            timerPort.armedDisconnectTimers should contain(
              (defaultLobbyId, lobby.configuration.timer)
            )
            val updatedHuman =
              lobbyPort.currentLobby(defaultLobbyId).value.players.find(_.id == humanId).value
            updatedHuman.strikes shouldBe 2
            updatedHuman.isOnline shouldBe false

      "arm or clear disconnect timer on presence events" in:
        val disconnecting = (human(humanId).offline - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.DISCONNECTING)
        val (service1, timer1, _, _) = createHarness(disconnecting)
        val active = (human(humanId) - bot(botId) - bot(otherBotId)).asLobby(LobbyStatus.IN_GAME)
        val (service2, timer2, _, _) = createHarness(active)

        for
          _ <- service1.handlePresenceEvent(defaultLobbyId)
          _ <- service2.handlePresenceEvent(defaultLobbyId)
        yield
          timer1.armedDisconnectTimers should contain(
            (defaultLobbyId, disconnecting.configuration.timer)
          )
          timer2.clearedDisconnectTimers should contain(defaultLobbyId)

      "ignore expirations for unknown players or non-active lobbies" in:
        val active = (human(humanId) - bot(botId) - bot(otherBotId)).asLobby(LobbyStatus.IN_GAME)
        val paused = active.copy(status = LobbyStatus.PAUSED)
        val waiting = active.copy(status = LobbyStatus.WAITING)
        val (vActive, _, inbound1, _) = createHarness(active)
        val (vPaused, _, inbound2, _) = createHarness(paused)
        val (vWaiting, _, inbound3, _) = createHarness(waiting)

        for
          _ <- vActive.handleTurnTimeout(defaultLobbyId, PlayerId(99))
          _ <- vPaused.handleTurnTimeout(defaultLobbyId, humanId)
          _ <- vWaiting.handleTurnTimeout(defaultLobbyId, humanId)
        yield
          inbound1.forcedFallbacks shouldBe empty
          inbound2.forcedFallbacks shouldBe empty
          inbound3.forcedFallbacks shouldBe empty

    "handling disconnect expiration" should:
      "replace offline players with bots, emit SystemEvent.afkReplaced, and resume game" in:
        val disconnecting = (human(humanId).offline - human(PlayerId(1)) - bot(otherBotId))
          .asLobby(LobbyStatus.DISCONNECTING)
        val (service, _, inbound, lobbyPort) = createHarness(disconnecting)

        service
          .handleDisconnectTimeout(defaultLobbyId)
          .map: _ =>
            lobbyPort.emittedEvents should contain(SystemEvent.afkReplaced(humanId))
            inbound.resumedGames shouldBe List(defaultLobbyId)
            lobbyPort.currentLobby(defaultLobbyId).value.status shouldBe LobbyStatus.IN_GAME
