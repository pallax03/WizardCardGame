package io.github.pallax03.wizard.e2e

import scala.concurrent.Future
import scala.concurrent.duration.*

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.adapters.inbound.http.{ApiSupport, AuthLobbyPlayer}
import io.github.pallax03.wizard.domain.lobby.BotsDifficulty
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.events.InvitationEvent
import io.github.pallax03.wizard.presentation.domain.model.basic.CardCodecs.given

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class BotMatchFlowE2ESpec extends AsyncWordSpec with Matchers with SystemE2ESuite:

  override protected def enableBotWorker: Boolean = true

  private val MaxSteps = 40

  private def playUntilRoundScored(
      human: AuthLobbyPlayer,
      ws: E2EWsClient,
      botBids: Set[PlayerId] = Set.empty,
      botPlays: Set[PlayerId] = Set.empty,
      trickWonSeen: Boolean = false,
      stepsLeft: Int = MaxSteps
  ): Future[(Set[PlayerId], Set[PlayerId], Boolean)] =
    if stepsLeft <= 0 then
      Future.failed(new IllegalStateException("Exceeded max steps waiting for RoundScored"))
    else
      val isTrackedEvent: E2EWsFrame => Boolean =
        case ev: E2EWsFrame.Event =>
          Set("RoundScored", "TrickWon", "BidPlaced", "CardPlayed").contains(ev.action) ||
          ev.decoded.exists:
            case _: InvitationEvent => true
            case _                  => false
        case _ => false

      val nextEvent = ws.awaitMessage("bot match event", 10.seconds):
        case ev: E2EWsFrame.Event if isTrackedEvent(ev) => ev

      nextEvent.flatMap:
        case ev if ev.action == "RoundScored" =>
          Future.successful((botBids, botPlays, trickWonSeen))
        case ev if ev.action == "TrickWon" =>
          playUntilRoundScored(human, ws, botBids, botPlays, trickWonSeen = true, stepsLeft - 1)
        case ev if ev.action == "BidPlaced" =>
          val updated = ev.playerId.filter(_ != human.playerId).fold(botBids)(botBids + _)
          playUntilRoundScored(human, ws, updated, botPlays, trickWonSeen, stepsLeft - 1)
        case ev if ev.action == "CardPlayed" =>
          val updated = ev.playerId.filter(_ != human.playerId).fold(botPlays)(botPlays + _)
          playUntilRoundScored(human, ws, botBids, updated, trickWonSeen, stepsLeft - 1)
        case ev =>
          ev.decoded match
            case Some(_: InvitationEvent.WaitingForTrump) =>
              httpClient
                .postJson(
                  s"${ApiSupport.lobbyPath(human.lobbyId)}/choose",
                  Card.Color.Red,
                  human.secret
                )
                .flatMap(_ =>
                  playUntilRoundScored(human, ws, botBids, botPlays, trickWonSeen, stepsLeft - 1)
                )
            case Some(InvitationEvent.WaitingForBid(_, _, invalidBid, _)) =>
              val bid = if invalidBid.contains(0) then 1 else 0
              httpClient
                .postJson(s"${ApiSupport.lobbyPath(human.lobbyId)}/place", bid, human.secret)
                .flatMap(_ =>
                  playUntilRoundScored(human, ws, botBids, botPlays, trickWonSeen, stepsLeft - 1)
                )
            case Some(InvitationEvent.WaitingForCard(_, legalCards, _)) =>
              httpClient
                .postJson(
                  s"${ApiSupport.lobbyPath(human.lobbyId)}/play",
                  legalCards.head,
                  human.secret
                )
                .flatMap(_ =>
                  playUntilRoundScored(human, ws, botBids, botPlays, trickWonSeen, stepsLeft - 1)
                )
            case _ =>
              playUntilRoundScored(human, ws, botBids, botPlays, trickWonSeen, stepsLeft - 1)

  "Distributed Human + Bot match flow (System E2E)" should:
    "dispatch bot turns via Redis Streams and tuProlog through RoundScored" in:
      for
        alice <- createLobby("Alice")
        bot1 <- joinLobby(alice.lobbyId, "Bot-1", Some(BotsDifficulty.Dumb))
        bot2 <- joinLobby(alice.lobbyId, "Bot-2", Some(BotsDifficulty.Dumb))
        wsAlice <- connectAndAwaitOnline(alice.lobbyId, alice)
        startRes <- httpClient.post(s"${ApiSupport.lobbyPath(alice.lobbyId)}/start", alice.secret)
        (botBids, botPlays, trickWonSeen) <- playUntilRoundScored(alice, wsAlice)
        checkpointExists <- redisExists(ChannelsKeys.gameCheckpoint(alice.lobbyId))
      yield
        val botIds = Set(bot1.playerId, bot2.playerId)
        startRes.status shouldBe 200
        botBids shouldBe botIds
        botPlays shouldBe botIds
        trickWonSeen shouldBe true
        checkpointExists shouldBe true
