package io.github.pallax03.wizard.e2e

import scala.concurrent.Future
import scala.concurrent.duration.*

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.adapters.inbound.http.{ApiSupport, AuthLobbyPlayer}
import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.core.state.PlayerGameState
import io.github.pallax03.wizard.domain.model.events.InvitationEvent
import io.github.pallax03.wizard.presentation.domain.model.basic.CardCodecs.given
import io.github.pallax03.wizard.presentation.domain.model.core.state.GameStateCodecs.given

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class HumanMatchFlowE2ESpec extends AsyncWordSpec with Matchers with SystemE2ESuite:

  private val MaxStepsPerPlayer = 20

  private def playRoundOne(
      lobbyId: LobbyId,
      seats: List[(AuthLobbyPlayer, E2EWsClient)]
  ): Future[Unit] =
    def drivePlayer(player: AuthLobbyPlayer, ws: E2EWsClient, stepsLeft: Int): Future[Unit] =
      if stepsLeft <= 0 then
        Future.failed(new IllegalStateException(s"Exceeded max steps for ${player.playerId}"))
      else
        val nextEvent =
          ws.awaitMessage(s"invitation or RoundScored (${player.playerId})", 8.seconds):
            case E2EWsFrame.Event(_, "RoundScored", _, _, _, _)              => None
            case E2EWsFrame.Event(_, _, _, _, _, Some(inv: InvitationEvent)) => Some(inv)
        nextEvent.flatMap:
          case None => Future.unit
          case Some(_: InvitationEvent.WaitingForTrump) =>
            httpClient
              .postJson(s"${ApiSupport.lobbyPath(lobbyId)}/choose", Card.Color.Red, player.secret)
              .flatMap(_ => drivePlayer(player, ws, stepsLeft - 1))
          case Some(InvitationEvent.WaitingForBid(_, _, invalidBid, _)) =>
            val bid = if invalidBid.contains(0) then 1 else 0
            httpClient
              .postJson(s"${ApiSupport.lobbyPath(lobbyId)}/place", bid, player.secret)
              .flatMap(_ => drivePlayer(player, ws, stepsLeft - 1))
          case Some(InvitationEvent.WaitingForCard(_, legalCards, _)) =>
            httpClient
              .postJson(s"${ApiSupport.lobbyPath(lobbyId)}/play", legalCards.head, player.secret)
              .flatMap(_ => drivePlayer(player, ws, stepsLeft - 1))

    Future.traverse(seats)((p, ws) => drivePlayer(p, ws, MaxStepsPerPlayer)).map(_ => ())

  "Human 3-player match lifecycle (System E2E)" should:
    "play a complete Round 1 over HTTP and WebSocket with Fog of War and Redis checkpoint" in:
      for
        alice <- createLobby("Alice")
        bob <- joinLobby(alice.lobbyId, "Bob")
        carol <- joinLobby(alice.lobbyId, "Carol")
        wsAlice <- connectAndAwaitOnline(alice.lobbyId, alice)
        wsBob <- connectAndAwaitOnline(alice.lobbyId, bob)
        wsCarol <- connectAndAwaitOnline(alice.lobbyId, carol)
        seats = List((alice, wsAlice), (bob, wsBob), (carol, wsCarol))
        startRes <- httpClient.post(s"${ApiSupport.lobbyPath(alice.lobbyId)}/start", alice.secret)
        _ <- Future.traverse(seats): (p, ws) =>
          ws.awaitMessage(s"GameStarted (${p.playerId})"):
            case ev: E2EWsFrame.Event if ev.action == "GameStarted" => ev
        _ <- Future.traverse(seats): (p, ws) =>
          ws.awaitMessage(s"RoundStarted (${p.playerId})"):
            case ev: E2EWsFrame.Event if ev.action == "RoundStarted" => ev
        dealtHands <- Future.traverse(seats): (p, ws) =>
          val dealtF = ws.awaitMessage(s"CardsDealt (${p.playerId})"):
            case ev: E2EWsFrame.Event if ev.action == "CardsDealt" => ev
          dealtF.map(ev => (p.playerId, ev.destinationId))
        gameStateRes <- httpClient.get(s"${ApiSupport.lobbyPath(alice.lobbyId)}/game", alice.secret)
        _ <- delay(100.millis)
        otherCardsLeaked = seats.exists: (p, ws) =>
          ws.hasBuffered:
            case ev: E2EWsFrame.Event if ev.action == "CardsDealt" =>
              ev.destinationId != Some(p.playerId)
            case _ => false
        _ <- playRoundOne(alice.lobbyId, seats)
        _ <- Future.traverse(seats): (p, ws) =>
          ws.awaitMessage(s"TrickWon (${p.playerId})"):
            case ev: E2EWsFrame.Event if ev.action == "TrickWon" => ev
        _ <- Future.traverse(seats): (p, ws) =>
          ws.awaitMessage(s"BidPlaced (${p.playerId})"):
            case ev: E2EWsFrame.Event if ev.action == "BidPlaced" => ev
        _ <- Future.traverse(seats): (p, ws) =>
          ws.awaitMessage(s"CardPlayed (${p.playerId})"):
            case ev: E2EWsFrame.Event if ev.action == "CardPlayed" => ev
        checkpointExists <- redisExists(ChannelsKeys.gameCheckpoint(alice.lobbyId))
      yield
        startRes.status shouldBe 200
        dealtHands.foreach((seatId, dealtTo) => dealtTo shouldBe Some(seatId))
        otherCardsLeaked shouldBe false
        gameStateRes.status shouldBe 200
        gameStateRes.bodyAs[PlayerGameState].value.playersIds should have size 3
        checkpointExists shouldBe true
