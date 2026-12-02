package io.github.pallax03.wizard.engine.model.core

import scala.language.postfixOps
import scala.reflect.ClassTag
import scala.util.Random

import io.github.pallax03.wizard.engine.model.basic.*
import io.github.pallax03.wizard.engine.model.core.GameActionError.*
import io.github.pallax03.wizard.engine.model.core.state.{GameState, ServerCoreState}
import io.github.pallax03.wizard.engine.model.events.InvitationEvent.WaitingForTrump
import io.github.pallax03.wizard.engine.model.events.{
  ActionEvent,
  LifecycleEvent,
  ProgressEvent,
  WizardEvent
}

import org.scalatest.EitherValues
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class GameEngineSpec extends AnyWordSpec with Matchers with EitherValues:

  import BasicTestDSL.*
  import bidding.*
  import gameplay.{Round, Table, next}

  val p1: PlayerId = PlayerId(1)
  val p2: PlayerId = PlayerId(2)
  val p3: PlayerId = PlayerId(3)
  val p4: PlayerId = PlayerId(4)

  val mockPlayersIds: List[PlayerId] = List(p1, p2, p3, p4)

  def createMockCore(round: Round): ServerCoreState =
    ServerCoreState.initialize(mockPlayersIds, round)

  extension (events: List[WizardEvent])
    private def indexOfEvent[E <: WizardEvent: ClassTag]: Int =
      events.indexWhere(summon[ClassTag[E]].runtimeClass.isInstance)

  private def seedForTrump(round: Round, pred: cards.Card => Boolean): Long =
    Iterator
      .from(0)
      .map(_.toLong)
      .find(s => pred(cards.Deck.create(new Random(s)).cards(mockPlayersIds.size * round)))
      .get

  "A GameEngine" should:
    "initialize a new game into Bidding when trump is not a Wizard" in:
      val seed = seedForTrump(Round.start, !_.isWizard)
      val engine = GameEngine.initializeGame(mockPlayersIds)(using new Random(seed))

      engine.state match
        case _: GameState.Bidding[?] => succeed
        case other                   => fail(s"Expected GameState.Bidding, got $other")

      val roundStartedIdx = engine.events.indexOfEvent[ProgressEvent.RoundStarted]
      val firstCardsDealtIdx = engine.events.indexOfEvent[ProgressEvent.CardsDealt]
      roundStartedIdx should be >= 0
      firstCardsDealtIdx should be > roundStartedIdx
      engine.hasEvent[ProgressEvent.PhaseChanged] shouldBe true

    "initialize a new game into ChoosingTrump when trump is a Wizard" in:
      val seed = seedForTrump(Round.start, _.isWizard)
      val engine = GameEngine.initializeGame(mockPlayersIds)(using new Random(seed))

      engine.state match
        case _: GameState.ChoosingTrump[?] => succeed
        case other                         => fail(s"Expected GameState.ChoosingTrump, got $other")

    "trigger completeRound and nextRoundOrEnd when the last trick of a round is played" in:
      val c0 = Two of Blue
      val c1 = Ten of Blue
      val c2 = Four of Red
      val c3 = Five of Blue

      val hands = handsOf(
        p4 holds c3
      )

      val core = createMockCore(1).copy(hands = hands)
      val currentTable = Table.empty + (p1 plays c0) + (p2 plays c1) + (p3 plays c2)

      val playingState = GameState.Playing(
        core = core,
        bids = Bids.empty,
        table = currentTable,
        playerTurn = p4,
        tricksWon = Tricks.empty
      )

      val seed = seedForTrump(Round.start.next, !_.isWizard)
      val action = GameAction.PlayCard(p4, c3)
      val engine = GameEngine.processAction(playingState, action)(using new Random(seed)).value

      engine.state match
        case bidding: GameState.Bidding[?] =>
          bidding.core.round shouldBe 2
        case other => fail(s"Expected transition to Round 2 Bidding, got $other")

      engine.hasEvent[ProgressEvent.RoundScored] shouldBe true
      engine.hasEvent[ProgressEvent.CardsDealt] shouldBe true

    "trigger nextRoundOrEnd to end the game when the last trick of the final round is played" in:
      val lastRound = 60 / mockPlayersIds.length
      val c0 = Two of Blue
      val c1 = Ten of Blue
      val c2 = Four of Red
      val c3 = Five of Blue

      val hands = handsOf(
        p4 holds c3
      )

      val core = createMockCore(lastRound).copy(hands = hands)
      val currentTable = Table.empty + (p1 plays c0) + (p2 plays c1) + (p3 plays c2)

      val playingState = GameState.Playing(
        core = core,
        bids = Bids.empty,
        table = currentTable,
        playerTurn = p4,
        tricksWon = Tricks.empty
      )

      val action = GameAction.PlayCard(p4, c3)
      val engine = GameEngine.processAction(playingState, action).value

      engine.state match
        case _: GameState.Ended => succeed
        case other              => fail(s"Expected GameState.Ended, got $other")

      engine.hasEvent[ProgressEvent.RoundScored] shouldBe true
      engine.hasEvent[LifecycleEvent.GameEnded] shouldBe true

    "allow resolving an unresolved wizard trump during ChoosingTrump phase" in:
      val core = createMockCore(1).updateTrump(Option(wizard).asTrump)
      val choosingState = GameState.ChoosingTrump(core)
      val action = GameAction.ResolveTrumpColor(p1, Color.Red)
      val engine = GameEngine.processAction(choosingState, action).value

      engine.state match
        case nextState: GameState.Bidding[?] =>
          nextState.core.trump.effectiveColor shouldBe Some(Color.Red)
        case _ => fail("Expected GameState.Bidding")
      engine.events should contain(ActionEvent.TrumpColorResolved(p1, Color.Red))

    "allow the current player to place a valid bid" in:
      val core = createMockCore(1)
      val biddingState = GameState.Bidding(core, Bids.empty, p1)
      val action = GameAction.PlaceBid(p1, 1)
      val engine = GameEngine.processAction(biddingState, action).value

      engine.state match
        case nextState: GameState.Bidding[?] =>
          nextState.playerTurn shouldBe p2
          nextState.bids(p1) shouldBe 1
        case _ => fail("Expected GameState.Bidding")

      engine.events should contain(ActionEvent.BidPlaced(p1, 1))

    "fail with NotYourTurn when a player places a bid out of turn" in:
      val core = createMockCore(1)
      val biddingState = GameState.Bidding(core, Bids.empty, p1)
      val p2Action = GameAction.PlaceBid(p2, 3)

      GameEngine.processAction(biddingState, p2Action) shouldBe Left(NotYourTurn(p1))

    "transition from Bidding to Playing phase when the last player places their bid" in:
      val hands = handsOf(
        p1 holds (Five of Red)
      )
      val core = createMockCore(1).copy(hands = hands)

      val currentBids = Bids.empty + (p1 place 0) + (p2 place 1) + (p3 place 0)
      val biddingState = GameState.Bidding(core, currentBids, p4)

      val action = GameAction.PlaceBid(p4, 1)
      val engine = GameEngine.processAction(biddingState, action).value

      engine.state match
        case playingState: GameState.Playing[?] =>
          playingState.table.playedCards.isEmpty shouldBe true
          playingState.playerTurn shouldBe p1
        case _ => fail("Expected GameState.Playing")

      engine.hasEvent[ProgressEvent.PhaseChanged] shouldBe true

    "allow playing a card, removing it from hand and adding it to the table" in:
      val c1 = Five of Blue
      val hands = handsOf(
        p1 holds c1,
        p2 holds c1
      )
      val core = createMockCore(1).copy(hands = hands)

      val playingState = GameState.Playing(
        core = core,
        bids = Bids.empty,
        table = Table.empty,
        playerTurn = p1,
        tricksWon = Tricks.empty
      )

      val action = GameAction.PlayCard(p1, c1)
      val engine = GameEngine.processAction(playingState, action).value

      engine.state match
        case nextState: GameState.Playing[?] =>
          nextState.table.playedCards should contain(c1)
          nextState.playerTurn shouldBe p2
        case _ => fail("Expected GameState.Playing")

    "evaluate the trick winner and reset the table when the trick is complete" in:
      val c0 = Two of Blue
      val c1 = Ten of Blue
      val c2 = Four of Red
      val c3 = Five of Blue

      val extraCard = Three of Yellow
      val hands = handsOf(
        p1 holds extraCard,
        p2 holds extraCard,
        p3 holds extraCard,
        p4 holds (c3 - extraCard)
      )

      val core = createMockCore(2).copy(hands = hands)
      val currentTable = Table.empty + (p1 plays c0) + (p2 plays c1) + (p3 plays c2)

      val playingState = GameState.Playing(
        core = core,
        bids = Bids.empty,
        table = currentTable,
        playerTurn = p4,
        tricksWon = Tricks.empty
      )

      val action = GameAction.PlayCard(p4, c3)
      val engine = GameEngine.processAction(playingState, action).value

      engine.state match
        case nextState: GameState.Playing[?] =>
          nextState.table.playedCards.isEmpty shouldBe true
          nextState.tricksWon(p2) shouldBe 1
          nextState.playerTurn shouldBe p2
        case _ => fail("Expected GameState.Playing")

    "fail with InvalidAction when does not match the current game state" in:
      val core = createMockCore(1)
      val choosingState = GameState.ChoosingTrump(core)
      val p1Action = GameAction.PlaceBid(p1, 1)

      GameEngine.processAction(choosingState, p1Action) shouldBe Left(
        InvalidAction(Option(WaitingForTrump(p1)))
      )
