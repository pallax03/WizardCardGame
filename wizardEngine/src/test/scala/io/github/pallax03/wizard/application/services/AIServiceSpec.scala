package io.github.pallax03.wizard.application.services

import scala.concurrent.Future

import io.github.pallax03.wizard.application.ports.outbound.AIPort
import io.github.pallax03.wizard.application.ports.{StubAIPort, StubGameEnginePort}
import io.github.pallax03.wizard.application.services.{AIError, AIService}
import io.github.pallax03.wizard.domain.lobby.{BotsDifficulty, defaultLobbyId}
import io.github.pallax03.wizard.domain.model.basic.*
import io.github.pallax03.wizard.domain.model.basic.bidding.{Bid, Bids, Tricks}
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.basic.gameplay.{Round, Table}
import io.github.pallax03.wizard.domain.model.core.state.{
  GameState,
  PlayerCoreState,
  PlayerGameState,
  ServerCoreState
}
import io.github.pallax03.wizard.domain.model.core.{
  AbortedGameException,
  GameAction,
  GameException,
  RecoveredGameException
}
import io.github.pallax03.wizard.domain.model.events.InvitationEvent.*
import io.github.pallax03.wizard.domain.model.rules.BiddingRules.*

import org.scalatest.EitherValues
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class AIServiceSpec extends AsyncWordSpec with Matchers with EitherValues:

  private class SpyAIPort(
      trump: Option[Card.Color] = Some(Blue),
      bid: Option[Bid] = Some(1),
      adjustedBid: Option[Bid] = Some(2),
      card: Option[Card] = None
  ) extends AIPort:
    var chooseCalls: Int = 0
    var bidCalls: Int = 0
    var adjustCalls: Int = 0
    var cardCalls: Int = 0
    var lastRejectedBid: Option[Bid] = None

    override def chooseTrump(
        state: GameState.ChoosingTrump[PlayerCoreState],
        playerId: PlayerId,
        difficulty: BotsDifficulty
    ): Option[Card.Color] =
      chooseCalls += 1
      trump

    override def computeBid(
        state: GameState.Bidding[PlayerCoreState],
        playerId: PlayerId,
        difficulty: BotsDifficulty
    ): Option[Bid] =
      bidCalls += 1
      bid

    override def adjustBid(
        state: GameState.Bidding[PlayerCoreState],
        playerId: PlayerId,
        difficulty: BotsDifficulty,
        rejectedBid: Bid
    ): Option[Bid] =
      adjustCalls += 1
      lastRejectedBid = Some(rejectedBid)
      adjustedBid

    override def computeCard(
        state: GameState.Playing[PlayerCoreState],
        playerId: PlayerId,
        difficulty: BotsDifficulty
    ): Option[Card] =
      cardCalls += 1
      card

  "AIService" when:
    val p1 = PlayerId(1)
    val p2 = PlayerId(2)
    val p3 = PlayerId(3)
    val players = List(p1, p2, p3)
    val sampleHand = ((Two of Blue) - (Ten of Red) - wizard).asHand
    val baseCore = PlayerCoreState.from(
      ServerCoreState
        .initialize(players, Round.start)
        .copy(hands = handsOf(p1 holds sampleHand.toList), trump = Option(Five of Green).asTrump),
      p1
    )

    def serviceFor(
        state: PlayerGameState,
        trump: Option[Card.Color] = Some(Blue),
        bid: Option[Bid] = Some(1),
        adjustedBid: Option[Bid] = Some(2),
        card: Option[Card] = None
    ): (AIService, SpyAIPort) =
      val port = SpyAIPort(trump, bid, adjustedBid, card)
      (AIService(port, StubGameEnginePort.returning(state)), port)

    "in ChoosingTrump phase" should:
      "delegate to chooseTrump and reject bid/card queries as InvalidPhase" in:
        val (service, port) = serviceFor(GameState.ChoosingTrump(baseCore), trump = Some(Red))
        for
          trumpRes <- service.resolvedTrumpColor(defaultLobbyId, p1)
          bidRes <- service.placeBid(defaultLobbyId, p1)
          cardRes <- service.bestCard(defaultLobbyId, p1)
        yield
          trumpRes shouldBe Right(Some(Red))
          port.chooseCalls shouldBe 1
          bidRes.left.value shouldBe a[AIError.InvalidPhase]
          cardRes.left.value shouldBe a[AIError.InvalidPhase]

    "in Bidding phase" should:
      "accept a valid initial bid without calling adjustBid" in:
        val (service, port) =
          serviceFor(GameState.Bidding(baseCore, Bids.empty + (p1 place 0), p2), bid = Some(1))
        service
          .placeBid(defaultLobbyId, p2)
          .map: res =>
            res shouldBe Right(Some(1))
            port.bidCalls shouldBe 1
            port.adjustCalls shouldBe 0

      "invoke adjustBid when initial bid violates Hook Rule or round bounds" in:
        val priorBids = Bids.empty + (p1 place 0) + (p2 place 1)
        val (hookService, hookPort) = serviceFor(
          GameState.Bidding(baseCore, priorBids, p3),
          bid = Some(0),
          adjustedBid = Some(1)
        )
        val (oobService, oobPort) = serviceFor(
          GameState.Bidding(baseCore, Bids.empty, p1),
          bid = Some(99),
          adjustedBid = Some(1)
        )
        for
          hookRes <- hookService.placeBid(defaultLobbyId, p3)
          oobRes <- oobService.placeBid(defaultLobbyId, p1)
        yield
          hookRes shouldBe Right(Some(1))
          hookPort.adjustCalls shouldBe 1
          hookPort.lastRejectedBid shouldBe Some(0)
          oobRes shouldBe Right(Some(1))
          oobPort.adjustCalls shouldBe 1
          oobPort.lastRejectedBid shouldBe Some(99)

      "return None when adjustBid is also illegal and skip adjustBid when computeBid is None" in:
        val priorBids = Bids.empty + (p1 place 0) + (p2 place 1)
        val (illegalBoth, _) = serviceFor(
          GameState.Bidding(baseCore, priorBids, p3),
          bid = Some(0),
          adjustedBid = Some(0)
        )
        val (emptyService, emptyPort) = serviceFor(
          GameState.Bidding(baseCore, priorBids, p3),
          bid = None,
          adjustedBid = Some(1)
        )
        for
          res1 <- illegalBoth.placeBid(defaultLobbyId, p3)
          res2 <- emptyService.placeBid(defaultLobbyId, p3)
        yield
          res1 shouldBe Right(None)
          res2 shouldBe Right(None)
          emptyPort.adjustCalls shouldBe 0

    "in Playing phase" should:
      "short-circuit single legal card without invoking computeCard" in:
        val singleCore = baseCore.copy(hand = (Two of Blue).asHand)
        val (service, port) = serviceFor(
          GameState.Playing(singleCore, Bids.empty, Table.empty, p1, Tricks.empty),
          card = Some(Ten of Red)
        )
        service
          .bestCard(defaultLobbyId, p1)
          .map: res =>
            res shouldBe Right(Some(Two of Blue))
            port.cardCalls shouldBe 0

      "return legal card from computeCard and filter out illegal off-suit recommendations" in:
        val table = Table.empty + (p1 plays (Four of Blue))
        val (legalService, _) = serviceFor(
          GameState.Playing(baseCore, Bids.empty + (p2 place 1), table, p2, Tricks.empty),
          card = Some(Two of Blue)
        )
        val (illegalService, _) = serviceFor(
          GameState.Playing(baseCore, Bids.empty + (p2 place 1), table, p2, Tricks.empty),
          card = Some(Ten of Red)
        )
        for
          legalRes <- legalService.bestCard(defaultLobbyId, p2)
          illegalRes <- illegalService.bestCard(defaultLobbyId, p2)
        yield
          legalRes shouldBe Right(Some(Two of Blue))
          illegalRes shouldBe Right(None)

    "handling engine failures" should:
      "map missing game state to AIError.GameNotFound" in:
        AIService(SpyAIPort(), StubGameEnginePort())
          .bestCard(defaultLobbyId, p1)
          .map(_ shouldBe Left(AIError.GameNotFound))

      "map corrupted engine state and recovery errors to AIError.NoHintFound" in:
        val errors = List(
          GameException.CorruptedState("bad"),
          RecoveredGameException(GameException.TableNoWinner),
          AbortedGameException(GameException.CorruptedHand(p1))
        )
        Future
          .traverse(errors)(ex =>
            AIService(SpyAIPort(), StubGameEnginePort.failing(ex)).bestCard(defaultLobbyId, p1)
          )
          .map(results => all(results) shouldBe Left(AIError.NoHintFound))

    "resolving bot invitations" should:
      val botId = PlayerId(1)
      val legalCards = (Ten of Blue) - (Five of Red)
      val botCore = PlayerCoreState.from(
        ServerCoreState
          .initialize(players, Round.start)
          .copy(hands = handsOf(botId holds legalCards), trump = Option(Five of Green).asTrump),
        botId
      )
      val trumpInv = WaitingForTrump(botId)
      val bidInv = WaitingForBid(botId, Round.start, Some(0))
      val cardInv = WaitingForCard(botId, legalCards, isTableEmpty = true)

      "return AI-suggested actions when hints are available" in:
        val cases = List(
          (
            AIService(
              StubAIPort(trump = Some(Yellow)),
              StubGameEnginePort.returning(GameState.ChoosingTrump(botCore))
            ),
            trumpInv,
            GameAction.ResolveTrumpColor(botId, Yellow)
          ),
          (
            AIService(
              StubAIPort(bid = Some(1)),
              StubGameEnginePort.returning(GameState.Bidding(botCore, Bids.empty, botId))
            ),
            bidInv,
            GameAction.PlaceBid(botId, 1)
          ),
          (
            AIService(
              StubAIPort(card = Some(Five of Red)),
              StubGameEnginePort.returning(
                GameState.Playing(botCore, Bids.empty, Table.empty, botId, Tricks.empty)
              )
            ),
            cardInv,
            GameAction.PlayCard(botId, Five of Red)
          )
        )
        Future
          .traverse(cases) { (service, invitation, expectedAction) =>
            service
              .resolveBotInvitation(defaultLobbyId, invitation, BotsDifficulty.Hard)
              .map(_ shouldBe expectedAction)
          }
          .map(_ => succeed)

      "fall back cleanly via FallbackStrategy when AI returns no hint" in:
        val inbound = StubGameEnginePort.returning(
          GameState.Playing(botCore, Bids.empty, Table.empty, botId, Tricks.empty)
        )
        AIService(StubAIPort(), inbound)
          .resolveBotInvitation(defaultLobbyId, cardInv, BotsDifficulty.Hard)
          .map:
            case GameAction.PlayCard(p, card) =>
              p shouldBe botId
              legalCards should contain(card)
            case other => fail(s"Unexpected action: $other")

      "fall back cleanly across all phases when AI returns no hint (Dumb)" in:
        val choosing = AIService(
          StubAIPort(),
          StubGameEnginePort.returning(GameState.ChoosingTrump(botCore))
        )
        val bidding = AIService(
          StubAIPort(),
          StubGameEnginePort.returning(GameState.Bidding(botCore, Bids.empty, botId))
        )
        val playing = AIService(
          StubAIPort(),
          StubGameEnginePort.returning(
            GameState.Playing(botCore, Bids.empty, Table.empty, botId, Tricks.empty)
          )
        )
        for
          a1 <- choosing.resolveBotInvitation(defaultLobbyId, trumpInv, BotsDifficulty.Dumb)
          a2 <- bidding.resolveBotInvitation(defaultLobbyId, bidInv, BotsDifficulty.Dumb)
          a3 <- playing.resolveBotInvitation(defaultLobbyId, cardInv, BotsDifficulty.Dumb)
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

      "fail cleanly when AI fails and state is absent or errored" in:
        for
          _ <- recoverToSucceededIf[IllegalStateException]:
            AIService(StubAIPort(), StubGameEnginePort())
              .resolveBotInvitation(defaultLobbyId, cardInv, BotsDifficulty.Hard)
          res <- recoverToSucceededIf[RuntimeException]:
            AIService(StubAIPort(), StubGameEnginePort.failing(new RuntimeException("boom")))
              .resolveBotInvitation(defaultLobbyId, cardInv, BotsDifficulty.Hard)
        yield res
