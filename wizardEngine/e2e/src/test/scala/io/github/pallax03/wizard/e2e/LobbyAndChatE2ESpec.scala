package io.github.pallax03.wizard.e2e

import scala.concurrent.duration.*

import io.github.pallax03.wizard.adapters.inbound.http.{ApiSupport, LobbyStateResponse}
import io.github.pallax03.wizard.domain.lobby.{ChatMessage, LobbyStatus}
import io.github.pallax03.wizard.presentation.http.HttpCodecs.given

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class LobbyAndChatE2ESpec extends AsyncWordSpec with Matchers with SystemE2ESuite:

  "Lobby, WebSocket auth, chat, and API docs (System E2E)" should:
    "create a lobby, join players, expose sanitized state, and reject invalid WS secrets" in:
      for
        alice <- createLobby("Alice")
        bob <- joinLobby(alice.lobbyId, "Bob")
        carol <- joinLobby(alice.lobbyId, "Carol")
        stateRes <- httpClient.get(ApiSupport.lobbyPath(alice.lobbyId))
        rejectedCode <- connectWsExpectingClose(alice.lobbyId, "wrong-secret")
      yield
        val state = stateRes.bodyAs[LobbyStateResponse].value
        stateRes.status shouldBe 200
        state.status shouldBe LobbyStatus.WAITING
        state.players.map(_.name) shouldBe List("Alice", "Bob", "Carol")
        state.players.map(_.id) shouldBe List(alice.playerId, bob.playerId, carol.playerId)
        stateRes.body should not include alice.secret.get
        stateRes.body should not include bob.secret.get
        rejectedCode shouldBe 4401.toShort

    "broadcast public chat to all clients and isolate DMs to destinationId" in:
      for
        alice <- createLobby("Alice")
        bob <- joinLobby(alice.lobbyId, "Bob")
        carol <- joinLobby(alice.lobbyId, "Carol")
        wsAlice <- connectAndAwaitOnline(alice.lobbyId, alice)
        wsBob <- connectAndAwaitOnline(alice.lobbyId, bob)
        wsCarol <- connectAndAwaitOnline(alice.lobbyId, carol)
        _ <- wsAlice.sendChat(ChatMessage(alice.playerId, "hello-lobby"))
        _ <- wsAlice.awaitMessage("public chat alice"):
          case E2EWsFrame.Chat(m) if m.text == "hello-lobby" => m
        _ <- wsBob.awaitMessage("public chat bob"):
          case E2EWsFrame.Chat(m) if m.text == "hello-lobby" => m
        _ <- wsCarol.awaitMessage("public chat carol"):
          case E2EWsFrame.Chat(m) if m.text == "hello-lobby" => m
        _ <- wsAlice.sendChat(ChatMessage(alice.playerId, "dm-for-bob", Some(bob.playerId)))
        bobDm <- wsBob.awaitMessage("dm for bob"):
          case E2EWsFrame.Chat(m) if m.text == "dm-for-bob" => m
        _ <- delay(150.millis)
        carolLeaked = wsCarol.hasBuffered:
          case E2EWsFrame.Chat(m) => m.text == "dm-for-bob"
          case _                  => false
      yield
        bobDm.destinationId shouldBe Some(bob.playerId)
        carolLeaked shouldBe false

    "serve AsyncAPI YAML and OpenAPI specifications over HTTP" in:
      for
        asyncApi <- httpClient.get(ApiSupport.AsyncApiYamlPath)
        openApi <- httpClient.get(s"/${ApiSupport.DocsPrefix}/docs.yaml")
      yield
        asyncApi.status shouldBe 200
        asyncApi.body should include("asyncapi:")
        openApi.status shouldBe 200
        openApi.body should include("openapi:")
