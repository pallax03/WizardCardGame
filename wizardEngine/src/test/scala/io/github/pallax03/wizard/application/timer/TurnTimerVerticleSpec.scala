package io.github.pallax03.wizard.application.timer

import io.github.pallax03.wizard.codecs.engine.lobby.LobbyPlayerCodecs.given
import io.github.pallax03.wizard.codecs.syntax.CodecSyntax.*
import io.github.pallax03.wizard.engine.lobby.*
import io.github.pallax03.wizard.engine.model.basic.PlayerId
import io.github.pallax03.wizard.engine.ports.{
  InMemoryLobbyStatePort,
  InMemoryPubSubPort,
  InMemoryTurnTimerPort,
  StubInboundPort
}

import org.scalatest.OptionValues
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class TurnTimerVerticleSpec extends AsyncWordSpec with Matchers with OptionValues:

  "TurnTimerVerticle" when:
    val humanId = PlayerId(0)
    val botId = PlayerId(1)
    val otherBotId = PlayerId(2)

    def createHarness(
        lobby: Lobby
    ): (
        TurnTimerVerticle,
        InMemoryPubSubPort,
        InMemoryTurnTimerPort,
        StubInboundPort,
        InMemoryLobbyStatePort
    ) =
      val pubSub = InMemoryPubSubPort()
      val timerPort = InMemoryTurnTimerPort()
      val inbound = StubInboundPort()
      val lobbyPort = InMemoryLobbyStatePort(lobby)
      val verticle = TurnTimerVerticle(pubSub, timerPort, inbound, lobbyPort)
      (verticle, pubSub, timerPort, inbound, lobbyPort)

    "arming turn timers" should:
      "use the dedicated 12s timeout for bots regardless of lobby timer configuration" in:
        val lobby = (human(humanId) - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.IN_GAME)
          .copy(configuration = GameConfiguration(timer = 90))
        val (verticle, _, timerPort, _, _) = createHarness(lobby)

        verticle
          .handleTurnEvent(LobbyPlayer(defaultLobbyId, botId).toJson)
          .map: _ =>
            timerPort.armedTurnTimers shouldBe List(
              (defaultLobbyId, botId, GameConfiguration.BOT_TURN_TIMEOUT_SECONDS)
            )

      "use the dedicated 12s timeout for AFK-replaced human seats" in:
        val replaced = human(humanId).replaceWithABot()
        val lobby = (replaced - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.IN_GAME)
          .copy(configuration = GameConfiguration(timer = 60))
        val (verticle, _, timerPort, _, _) = createHarness(lobby)

        verticle
          .handleTurnEvent(LobbyPlayer(defaultLobbyId, humanId).toJson)
          .map: _ =>
            timerPort.armedTurnTimers shouldBe List(
              (defaultLobbyId, humanId, GameConfiguration.BOT_TURN_TIMEOUT_SECONDS)
            )

      "apply strike-decayed TTL for active human players" in:
        val lobby = (human(humanId).withStrikes(1) - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.IN_GAME)
          .copy(configuration = GameConfiguration())
        val (verticle, _, timerPort, _, _) = createHarness(lobby)

        verticle
          .handleTurnEvent(LobbyPlayer(defaultLobbyId, humanId).toJson)
          .map: _ =>
            timerPort.armedTurnTimers shouldBe List((defaultLobbyId, humanId, 16))

      "ignore events for paused lobbies, unknown players, or malformed payloads" in:
        val pausedLobby = (human(humanId) - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.PAUSED)
        val (pausedVerticle, _, pausedTimer, _, _) = createHarness(pausedLobby)
        val activeLobby = (human(humanId) - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.IN_GAME)
        val (activeVerticle, _, activeTimer, _, _) = createHarness(activeLobby)

        for
          _ <- pausedVerticle.handleTurnEvent(LobbyPlayer(defaultLobbyId, botId).toJson)
          _ <- activeVerticle.handleTurnEvent(LobbyPlayer(defaultLobbyId, PlayerId(99)).toJson)
          _ <- activeVerticle.handleTurnEvent("{not-json")
        yield
          pausedTimer.armedTurnTimers shouldBe empty
          activeTimer.armedTurnTimers shouldBe empty

    "handling turn expiration" should:
      "force a fallback action for bots without incrementing strikes or emitting offline events" in:
        val lobby = (human(humanId) - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.IN_GAME)
        val (verticle, pubSub, _, inbound, lobbyPort) = createHarness(lobby)

        verticle
          .handleTurnTimeout(defaultLobbyId, botId)
          .map: _ =>
            inbound.forcedFallbacks shouldBe List((defaultLobbyId, botId))
            pubSub.published shouldBe empty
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
        val (verticle, pubSub, _, inbound, lobbyPort) = createHarness(lobby)

        verticle
          .handleTurnTimeout(defaultLobbyId, humanId)
          .map: _ =>
            inbound.forcedFallbacks shouldBe List((defaultLobbyId, humanId))
            pubSub.published shouldBe empty
            val updatedHuman =
              lobbyPort.currentLobby(defaultLobbyId).value.players.find(_.id == humanId).value
            updatedHuman.strikes shouldBe 1
            updatedHuman.isOnline shouldBe true

      "mark humans offline and emit SystemEvent.offline when maxStrikes is reached" in:
        val lobby = (human(humanId).withStrikes(1) - bot(botId) - bot(otherBotId))
          .asLobby(LobbyStatus.IN_GAME)
          .copy(configuration = GameConfiguration())
        val (verticle, _, timerPort, inbound, lobbyPort) = createHarness(lobby)

        verticle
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
        val (verticle1, _, timer1, _, _) = createHarness(disconnecting)
        val active = (human(humanId) - bot(botId) - bot(otherBotId)).asLobby(LobbyStatus.IN_GAME)
        val (verticle2, _, timer2, _, _) = createHarness(active)

        for
          _ <- verticle1.handlePresenceEvent(defaultLobbyId)
          _ <- verticle2.handlePresenceEvent(defaultLobbyId)
        yield
          timer1.armedDisconnectTimers should contain(
            (defaultLobbyId, disconnecting.configuration.timer)
          )
          timer2.clearedDisconnectTimers should contain(defaultLobbyId)

      "ignore expirations for unknown players or non-active lobbies" in:
        val active = (human(humanId) - bot(botId) - bot(otherBotId)).asLobby(LobbyStatus.IN_GAME)
        val paused = active.copy(status = LobbyStatus.PAUSED)
        val waiting = active.copy(status = LobbyStatus.WAITING)
        val (vActive, pubSub1, _, inbound1, _) = createHarness(active)
        val (vPaused, pubSub2, _, inbound2, _) = createHarness(paused)
        val (vWaiting, pubSub3, _, inbound3, _) = createHarness(waiting)

        for
          _ <- vActive.handleTurnTimeout(defaultLobbyId, PlayerId(99))
          _ <- vPaused.handleTurnTimeout(defaultLobbyId, humanId)
          _ <- vWaiting.handleTurnTimeout(defaultLobbyId, humanId)
        yield
          inbound1.forcedFallbacks shouldBe empty
          pubSub1.published shouldBe empty
          inbound2.forcedFallbacks shouldBe empty
          pubSub2.published shouldBe empty
          inbound3.forcedFallbacks shouldBe empty
          pubSub3.published shouldBe empty
