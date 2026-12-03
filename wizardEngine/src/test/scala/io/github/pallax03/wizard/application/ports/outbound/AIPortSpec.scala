package io.github.pallax03.wizard.application.ports.outbound

import scala.concurrent.Future

import io.github.pallax03.wizard.application.ports.inbound.GameEnginePort

import org.scalatest.EitherValues
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class AIPortSpec extends AsyncWordSpec with Matchers with EitherValues:

  import io.github.pallax03.wizard.domain.lobby.{AIError, BotsDifficulty, defaultLobbyId}
  import io.github.pallax03.wizard.domain.model.basic.*
  import io.github.pallax03.wizard.domain.model.basic.bidding.{Bid, Bids, Tricks}
  import io.github.pallax03.wizard.domain.model.basic.cards.Card
  import io.github.pallax03.wizard.domain.model.basic.gameplay.{Round, Table}
  import io.github.pallax03.wizard.domain.model.core.{
    AbortedGameException,
    GameException,
    RecoveredGameException
  }
  import io.github.pallax03.wizard.domain.model.core.state.{
    GameState,
    PlayerCoreState,
    PlayerGameState,
    ServerCoreState
  }

  private class FakeAIPort(
      inbound: GameEnginePort,
      trump: Option[Card.Color] = Some(Blue),
      bid: Option[Bid] = Some(1),
      adjustedBid: Option[Bid] = Some(2),
      card: Option[Card] = None
  ) extends AIPort(inbound):
    var chooseCalls: Int = 0
    var bidCalls: Int = 0
    var adjustCalls: Int = 0
    var cardCalls: Int = 0
    var lastRejectedBid: Option[Bid] = None

    override protected def chooseTrump(
        state: GameState.ChoosingTrump[PlayerCoreState],
        playerId: PlayerId,
        difficulty: BotsDifficulty
    ): Option[Card.Color] =
      chooseCalls += 1
      trump

    override protected def computeBid(
        state: GameState.Bidding[PlayerCoreState],
        playerId: PlayerId,
        difficulty: BotsDifficulty
    ): Option[Bid] =
      bidCalls += 1
      bid

    override protected def adjustBid(
        state: GameState.Bidding[PlayerCoreState],
        playerId: PlayerId,
        difficulty: BotsDifficulty,
        rejectedBid: Bid
    ): Option[Bid] =
      adjustCalls += 1
      lastRejectedBid = Some(rejectedBid)
      adjustedBid

    override protected def computeCard(
        state: GameState.Playing[PlayerCoreState],
        playerId: PlayerId,
        difficulty: BotsDifficulty
    ): Option[Card] =
      cardCalls += 1
      card

  "AIPort" when:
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

    def portFor(
        state: PlayerGameState,
        trump: Option[Card.Color] = Some(Blue),
        bid: Option[Bid] = Some(1),
        adjustedBid: Option[Bid] = Some(2),
        card: Option[Card] = None
    ): FakeAIPort =
      FakeAIPort(StubInboundPort.returning(state), trump, bid, adjustedBid, card)

    "in ChoosingTrump phase" should:
      "delegate to chooseTrump and reject bid/card queries as InvalidPhase" in:
        val port = portFor(GameState.ChoosingTrump(baseCore), trump = Some(Red))
        for
          trumpRes <- port.resolvedTrumpColor(defaultLobbyId, p1)
          bidRes <- port.placeBid(defaultLobbyId, p1)
          cardRes <- port.bestCard(defaultLobbyId, p1)
        yield
          trumpRes shouldBe Right(Some(Red))
          port.chooseCalls shouldBe 1
          bidRes.left.value shouldBe a[AIError.InvalidPhase]
          cardRes.left.value shouldBe a[AIError.InvalidPhase]

    "in Bidding phase" should:
      "accept a valid initial bid without calling adjustBid" in:
        val port =
          portFor(GameState.Bidding(baseCore, Bids.empty + (p1 place 0), p2), bid = Some(1))
        port
          .placeBid(defaultLobbyId, p2)
          .map: res =>
            res shouldBe Right(Some(1))
            port.bidCalls shouldBe 1
            port.adjustCalls shouldBe 0

      "invoke adjustBid when initial bid violates Hook Rule or round bounds" in:
        val priorBids = Bids.empty + (p1 place 0) + (p2 place 1)
        val hookPort = portFor(
          GameState.Bidding(baseCore, priorBids, p3),
          bid = Some(0),
          adjustedBid = Some(1)
        )
        val oobPort = portFor(
          GameState.Bidding(baseCore, Bids.empty, p1),
          bid = Some(99),
          adjustedBid = Some(1)
        )
        for
          hookRes <- hookPort.placeBid(defaultLobbyId, p3)
          oobRes <- oobPort.placeBid(defaultLobbyId, p1)
        yield
          hookRes shouldBe Right(Some(1))
          hookPort.adjustCalls shouldBe 1
          hookPort.lastRejectedBid shouldBe Some(0)
          oobRes shouldBe Right(Some(1))
          oobPort.adjustCalls shouldBe 1
          oobPort.lastRejectedBid shouldBe Some(99)

      "return None when adjustBid is also illegal and skip adjustBid when computeBid is None" in:
        val priorBids = Bids.empty + (p1 place 0) + (p2 place 1)
        val illegalBoth = portFor(
          GameState.Bidding(baseCore, priorBids, p3),
          bid = Some(0),
          adjustedBid = Some(0)
        )
        val emptyBid = portFor(
          GameState.Bidding(baseCore, priorBids, p3),
          bid = None,
          adjustedBid = Some(1)
        )
        for
          res1 <- illegalBoth.placeBid(defaultLobbyId, p3)
          res2 <- emptyBid.placeBid(defaultLobbyId, p3)
        yield
          res1 shouldBe Right(None)
          res2 shouldBe Right(None)
          emptyBid.adjustCalls shouldBe 0

    "in Playing phase" should:
      "short-circuit single legal card without invoking computeCard" in:
        val singleCore = baseCore.copy(hand = (Two of Blue).asHand)
        val port = portFor(
          GameState.Playing(singleCore, Bids.empty, Table.empty, p1, Tricks.empty),
          card = Some(Ten of Red)
        )
        port
          .bestCard(defaultLobbyId, p1)
          .map: res =>
            res shouldBe Right(Some(Two of Blue))
            port.cardCalls shouldBe 0

      "return legal card from computeCard and filter out illegal off-suit recommendations" in:
        val table = Table.empty + (p1 plays (Four of Blue))
        val legalPort = portFor(
          GameState.Playing(baseCore, Bids.empty + (p2 place 1), table, p2, Tricks.empty),
          card = Some(Two of Blue)
        )
        val illegalPort = portFor(
          GameState.Playing(baseCore, Bids.empty + (p2 place 1), table, p2, Tricks.empty),
          card = Some(Ten of Red)
        )
        for
          legalRes <- legalPort.bestCard(defaultLobbyId, p2)
          illegalRes <- illegalPort.bestCard(defaultLobbyId, p2)
        yield
          legalRes shouldBe Right(Some(Two of Blue))
          illegalRes shouldBe Right(None)

    "handling engine failures" should:
      "map missing game state to AIError.GameNotFound" in:
        FakeAIPort(StubInboundPort())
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
            FakeAIPort(StubInboundPort.failing(ex)).bestCard(defaultLobbyId, p1)
          )
          .map(results => all(results) shouldBe Left(AIError.NoHintFound))
