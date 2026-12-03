package io.github.pallax03.wizard.application.services

import io.github.pallax03.wizard.application.ports.outbound.{
  InMemoryLobbyStatePort,
  InMemoryPubSubPort,
  StubInboundPort
}
import io.github.pallax03.wizard.domain.lobby.*
import io.github.pallax03.wizard.domain.model.basic.PlayerId

import org.scalatest.OptionValues
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class PlayerSessionServiceSpec extends AsyncWordSpec with Matchers with OptionValues:

  "PlayerSessionService" when:
    val p1 = PlayerId(1)
    val p2 = PlayerId(2)
    val p3 = PlayerId(3)

    def harness(lobby: Option[Lobby]) =
      val lobbyPort = lobby.fold(InMemoryLobbyStatePort())(InMemoryLobbyStatePort(_))
      val pubSub = InMemoryPubSubPort()
      val engine = StubInboundPort()
      val service = PlayerSessionService(lobbyPort, pubSub, engine)
      (service, lobbyPort, pubSub, engine)

    "handling player connections" should:
      "mark player online, emit SystemEvent.online, publish presence, and resume active games" in:
        val lobby = (human(p1).offline - bot(p2) - bot(p3)).asLobby(LobbyStatus.DISCONNECTING)
        val (service, lobbyPort, pubSub, engine) = harness(Some(lobby))

        service
          .onPlayerConnected(defaultLobbyId, p1)
          .map: _ =>
            lobbyPort.currentLobby(defaultLobbyId).value.players.head.isOnline shouldBe true
            lobbyPort.emittedEvents should contain(SystemEvent.online(p1))
            pubSub.publishedPresences shouldBe List(defaultLobbyId)
            engine.resumedGames shouldBe List(defaultLobbyId)

      "not resume game when lobby is PAUSED or WAITING" in:
        val paused = (human(p1).offline - bot(p2) - bot(p3)).asLobby(LobbyStatus.PAUSED)
        val waiting = (human(p1).offline - bot(p2) - bot(p3)).asLobby(LobbyStatus.WAITING)
        val (sPaused, _, pPaused, ePaused) = harness(Some(paused))
        val (sWaiting, _, pWaiting, eWaiting) = harness(Some(waiting))

        for
          _ <- sPaused.onPlayerConnected(defaultLobbyId, p1)
          _ <- sWaiting.onPlayerConnected(defaultLobbyId, p1)
        yield
          pPaused.publishedPresences shouldBe List(defaultLobbyId)
          pWaiting.publishedPresences shouldBe List(defaultLobbyId)
          ePaused.resumedGames shouldBe empty
          eWaiting.resumedGames shouldBe empty

      "handle missing lobby gracefully" in:
        val (service, _, pubSub, engine) = harness(None)
        service
          .onPlayerConnected(defaultLobbyId, p1)
          .map: _ =>
            pubSub.publishedPresences shouldBe empty
            engine.resumedGames shouldBe empty

    "handling player disconnections" should:
      "mark player offline, emit SystemEvent.offline, and publish presence" in:
        val lobby = (human(p1) - bot(p2) - bot(p3)).asLobby(LobbyStatus.IN_GAME)
        val (service, lobbyPort, pubSub, _) = harness(Some(lobby))

        service
          .onPlayerDisconnected(defaultLobbyId, p1)
          .map: _ =>
            lobbyPort.currentLobby(defaultLobbyId).value.players.head.isOnline shouldBe false
            lobbyPort.emittedEvents should contain(SystemEvent.offline(p1))
            pubSub.publishedPresences shouldBe List(defaultLobbyId)

    "routing chat messages" should:
      "delegate broadcast and unicast messages to PubSubPort.publishChat" in:
        val (service, _, pubSub, _) = harness(None)
        val broadcast = ChatMessage(p1, "hello all")
        val unicast = ChatMessage(p1, "psst", destinationId = Some(p2))

        for
          _ <- service.routeChatMessage(defaultLobbyId, broadcast)
          _ <- service.routeChatMessage(defaultLobbyId, unicast)
        yield pubSub.publishedChats shouldBe List(
          (defaultLobbyId, broadcast),
          (defaultLobbyId, unicast)
        )
