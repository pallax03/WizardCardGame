package io.github.pallax03.wizard.application.services.bot.strategy

import scala.concurrent.Future

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class BotStrategySpec extends AsyncWordSpec with Matchers:

  import io.github.pallax03.wizard.domain.lobby.{BotsDifficulty, defaultLobbyId}
  import io.github.pallax03.wizard.domain.model.basic.*
  import io.github.pallax03.wizard.domain.model.basic.bidding.{Bid, Bids, Tricks}
  import io.github.pallax03.wizard.domain.model.basic.cards.Card
  import io.github.pallax03.wizard.domain.model.basic.gameplay.{Round, Table}
  import io.github.pallax03.wizard.domain.model.core.GameAction
  import io.github.pallax03.wizard.domain.model.core.state.{
    GameState,
    PlayerCoreState,
    ServerCoreState
  }
  import io.github.pallax03.wizard.domain.model.events.InvitationEvent.*
  import io.github.pallax03.wizard.domain.model.rules.validateBid
  import io.github.pallax03.wizard.application.ports.outbound.{StubAIPort, StubInboundPort}

  "BotStrategy" when:
    val botId = PlayerId(1)
    val players = List(botId, PlayerId(2), PlayerId(3))
    val legalCards = (Ten of Blue) - (Five of Red)
    val core = PlayerCoreState.from(
      ServerCoreState
        .initialize(players, Round.start)
        .copy(hands = handsOf(botId holds legalCards), trump = Option(Five of Green).asTrump),
      botId
    )
    val trumpInv = WaitingForTrump(botId)
    val bidInv = WaitingForBid(botId, Round.start, Some(0))
    val cardInv = WaitingForCard(botId, legalCards, isTableEmpty = true)

    def prologStrategy(
        inbound: StubInboundPort,
        trump: Option[Card.Color] = None,
        bid: Option[Bid] = None,
        card: Option[Card] = None
    ): BotStrategy =
      BotStrategy(BotsDifficulty.Hard, StubAIPort(inbound, trump, bid, card))

    "using Dumb difficulty" should:
      "resolve trump, bid, and card moves using PlayerGameState" in:
        val choosing =
          BotStrategy(
            BotsDifficulty.Dumb,
            StubAIPort(StubInboundPort.returning(GameState.ChoosingTrump(core)))
          )
        val bidding =
          BotStrategy(
            BotsDifficulty.Dumb,
            StubAIPort(StubInboundPort.returning(GameState.Bidding(core, Bids.empty, botId)))
          )
        val playing =
          BotStrategy(
            BotsDifficulty.Dumb,
            StubAIPort(
              StubInboundPort.returning(
                GameState.Playing(core, Bids.empty, Table.empty, botId, Tricks.empty)
              )
            )
          )
        for
          a1 <- choosing.resolveInvitation(defaultLobbyId, trumpInv)
          a2 <- bidding.resolveInvitation(defaultLobbyId, bidInv)
          a3 <- playing.resolveInvitation(defaultLobbyId, cardInv)
        yield
          a1 match
            case GameAction.ResolveTrumpColor(p, color) =>
              p shouldBe botId
              Card.Color.values should contain(color)
            case other => fail(s"Unexpected trump action: $other")
          a2 match
            case GameAction.PlaceBid(p, bid) =>
              p shouldBe botId
              bid.validateBid(Round.start, Bids.empty, players.size).isRight shouldBe true
            case other => fail(s"Unexpected bid action: $other")
          a3 match
            case GameAction.PlayCard(p, card) =>
              p shouldBe botId
              legalCards should contain(card)
            case other => fail(s"Unexpected play action: $other")

      "fail cleanly when PlayerGameState is absent" in:
        val dumb = BotStrategy(BotsDifficulty.Dumb, StubAIPort(StubInboundPort()))
        recoverToSucceededIf[IllegalStateException]:
          dumb.resolveInvitation(defaultLobbyId, cardInv)

    "using Prolog difficulty" should:
      "return AI-suggested actions when hints are available" in:
        val cases = List(
          (
            prologStrategy(
              StubInboundPort.returning(GameState.ChoosingTrump(core)),
              trump = Some(Yellow)
            ),
            trumpInv,
            GameAction.ResolveTrumpColor(botId, Yellow)
          ),
          (
            prologStrategy(
              StubInboundPort.returning(GameState.Bidding(core, Bids.empty, botId)),
              bid = Some(1)
            ),
            bidInv,
            GameAction.PlaceBid(botId, 1)
          ),
          (
            prologStrategy(
              StubInboundPort.returning(
                GameState.Playing(core, Bids.empty, Table.empty, botId, Tricks.empty)
              ),
              card = Some(Five of Red)
            ),
            cardInv,
            GameAction.PlayCard(botId, Five of Red)
          )
        )
        Future
          .traverse(cases) { (strategy, invitation, expectedAction) =>
            strategy.resolveInvitation(defaultLobbyId, invitation).map(_ shouldBe expectedAction)
          }
          .map(_ => succeed)

      "fall back cleanly when AI returns no hint and state is available" in:
        val inbound = StubInboundPort.returning(
          GameState.Playing(core, Bids.empty, Table.empty, botId, Tricks.empty)
        )
        prologStrategy(inbound)
          .resolveInvitation(defaultLobbyId, cardInv)
          .map:
            case GameAction.PlayCard(p, card) =>
              p shouldBe botId
              legalCards should contain(card)
            case other => fail(s"Unexpected action: $other")

      "fail cleanly when AI fails and state is absent or errored" in:
        for
          _ <- recoverToSucceededIf[IllegalStateException]:
            prologStrategy(StubInboundPort()).resolveInvitation(defaultLobbyId, cardInv)
          res <- recoverToSucceededIf[RuntimeException]:
            prologStrategy(StubInboundPort.failing(new RuntimeException("boom")))
              .resolveInvitation(defaultLobbyId, cardInv)
        yield res
