package io.github.pallax03.wizard.application.services
import scala.collection.mutable
import scala.concurrent.{Future, Promise}

import io.github.pallax03.wizard.application.ports.*
import io.github.pallax03.wizard.application.ports.outbound.*
import io.github.pallax03.wizard.application.services.{AIService, BotTurnService}
import io.github.pallax03.wizard.domain.lobby.*
import io.github.pallax03.wizard.domain.model.basic.*
import io.github.pallax03.wizard.domain.model.basic.bidding.Bids
import io.github.pallax03.wizard.domain.model.basic.gameplay.Round
import io.github.pallax03.wizard.domain.model.core.state.{
  GameState,
  PlayerCoreState,
  PlayerGameState,
  ServerCoreState
}
import io.github.pallax03.wizard.domain.model.core.{GameAction, GameActionError}
import io.github.pallax03.wizard.domain.model.events.InvitationEvent

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class BotTurnServiceSpec extends AsyncWordSpec with Matchers:

  private def newService(
      taskQueue: BotTaskQueuePort = InMemoryBotTaskQueuePort(),
      lobby: Option[Lobby] = None,
      inbound: StubGameEnginePort = StubGameEnginePort(),
      recordedDelays: mutable.ListBuffer[Int] = mutable.ListBuffer.empty
  ): BotTurnService =
    val lobbyPort = lobby.fold(InMemoryLobbyStatePort())(InMemoryLobbyStatePort(_))
    BotTurnService(
      AIService(StubAIPort(bid = Some(1)), inbound),
      lobbyPort,
      inbound,
      taskQueue,
      delayMs =>
        recordedDelays.addOne(delayMs)
        Future.unit
    )

  "BotTurnService" when:
    "polling and reclaiming tasks" should:
      "ack tasks for missing lobbies immediately without invoking GameEnginePort" in:
        val p1 = PlayerId(1)
        val missingLobbyTask = BotTaskEntry(
          "1-0",
          BotTask(defaultLobbyId, InvitationEvent.WaitingForBid(p1, 1))
        )
        val queue =
          InMemoryBotTaskQueuePort(
            polled = List(missingLobbyTask),
            reclaimed = List(missingLobbyTask)
          )
        val inbound = StubGameEnginePort()
        val service = newService(queue, inbound = inbound)

        for
          _ <- service.poll()
          _ <- service.reclaim()
        yield
          queue.pollCalls should have size 1
          queue.reclaimCalls should have size 1
          queue.ackedIds shouldBe List("1-0", "1-0")
          inbound.submittedActions shouldBe empty

      "resolve bot invitation end-to-end (strategy -> delay -> submit -> ack)" in:
        val b1 = PlayerId(1)
        val players = List(PlayerId(0), b1, PlayerId(2))
        val lobby = (human(PlayerId(0)) - bot(b1) - bot(PlayerId(2))).asLobby(LobbyStatus.IN_GAME)
        val core = PlayerCoreState.from(
          ServerCoreState
            .initialize(players, Round.start)
            .copy(hands = handsOf(b1 holds (One of Red))),
          b1
        )
        val inbound = StubGameEnginePort.returning(GameState.Bidding(core, Bids.empty, b1))
        val inv = InvitationEvent.WaitingForBid(b1, 1, isFirstBid = true)
        val queue =
          InMemoryBotTaskQueuePort(polled = List(BotTaskEntry("2-0", BotTask(defaultLobbyId, inv))))
        val delays = mutable.ListBuffer.empty[Int]
        val service = newService(queue, Some(lobby), inbound, delays)

        service
          .poll()
          .map: _ =>
            delays should have size 1
            delays.head should be >= 5800
            inbound.submittedActions shouldBe List((defaultLobbyId, GameAction.PlaceBid(b1, 1)))
            queue.ackedIds shouldBe List("2-0")

    "submitting bot actions with fallback" should:
      "submit the chosen action cleanly when accepted" in:
        val p1 = PlayerId(1)
        val inbound = StubGameEnginePort()
        val service = newService(inbound = inbound)
        val inv = InvitationEvent.WaitingForBid(p1, 1, isFirstBid = true)
        val action = GameAction.PlaceBid(p1, 1)

        service
          .submitWithFallback(defaultLobbyId, inv, action)
          .map: _ =>
            inbound.submittedActions shouldBe List((defaultLobbyId, action))
            inbound.forcedFallbacks shouldBe empty

      "force fallback when GameEnginePort rejects the submitted action" in:
        val p1 = PlayerId(1)
        val inbound =
          StubGameEnginePort(actionResult =
            Future.successful(Left(GameActionError.NotYourTurn(PlayerId(2))))
          )
        val service = newService(inbound = inbound)
        val inv = InvitationEvent.WaitingForBid(p1, 1, isFirstBid = true)
        val action = GameAction.PlaceBid(p1, 1)

        service
          .submitWithFallback(defaultLobbyId, inv, action)
          .map: _ =>
            inbound.submittedActions shouldBe List((defaultLobbyId, action))
            inbound.forcedFallbacks shouldBe List((defaultLobbyId, p1))

    "computing bot turn delays" should:
      "include the recap delay for lead cards, opening bids after round 1, and trump choice" in:
        val service = newService()
        val p1 = PlayerId(1)
        service.computeDelay(InvitationEvent.WaitingForCard(p1, Nil, isTableEmpty = true)) should
          be >= 5800
        service.computeDelay(InvitationEvent.WaitingForCard(p1, Nil, isTableEmpty = false)) should
          be < 5000
        service.computeDelay(InvitationEvent.WaitingForBid(p1, 2, isFirstBid = true)) should
          be >= 5800
        service.computeDelay(InvitationEvent.WaitingForBid(p1, 2, isFirstBid = false)) should
          be < 5000
        service.computeDelay(InvitationEvent.WaitingForTrump(p1)) should be >= 5800

    "overlapping turn delay with AI resolution" should:
      "start the delay timer before AI resolution completes" in:
        val b1 = PlayerId(1)
        val players = List(PlayerId(0), b1, PlayerId(2))
        val lobby = (human(PlayerId(0)) - bot(b1) - bot(PlayerId(2))).asLobby(LobbyStatus.IN_GAME)
        val core = PlayerCoreState.from(
          ServerCoreState
            .initialize(players, Round.start)
            .copy(hands = handsOf(b1 holds (One of Red))),
          b1
        )
        val statePromise = Promise[Option[PlayerGameState]]()
        val delayStarted = Promise[Unit]()
        val delayPromise = Promise[Unit]()
        val inbound = new StubGameEnginePort():
          override def getState(
              lobbyId: LobbyId,
              playerId: PlayerId
          ): Future[Option[PlayerGameState]] =
            statePromise.future
        val inv = InvitationEvent.WaitingForBid(b1, 1, isFirstBid = true)
        val queue =
          InMemoryBotTaskQueuePort(polled = List(BotTaskEntry("3-0", BotTask(defaultLobbyId, inv))))
        val delays = mutable.ListBuffer.empty[Int]
        val service = BotTurnService(
          AIService(StubAIPort(bid = Some(1)), inbound),
          InMemoryLobbyStatePort(lobby),
          inbound,
          queue,
          delayMs =>
            delays.addOne(delayMs)
            delayStarted.trySuccess(())
            delayPromise.future
        )

        val pollF = service.poll()
        for
          _ <- delayStarted.future
          _ = delays should have size 1
          _ = inbound.submittedActions shouldBe empty
          _ = delayPromise.success(())
          _ = statePromise.success(Some(GameState.Bidding(core, Bids.empty, b1)))
          _ <- pollF
        yield
          inbound.submittedActions shouldBe List((defaultLobbyId, GameAction.PlaceBid(b1, 1)))
          queue.ackedIds shouldBe List("3-0")

      "still wait for the remaining delay when AI finishes first" in:
        val b1 = PlayerId(1)
        val players = List(PlayerId(0), b1, PlayerId(2))
        val lobby = (human(PlayerId(0)) - bot(b1) - bot(PlayerId(2))).asLobby(LobbyStatus.IN_GAME)
        val core = PlayerCoreState.from(
          ServerCoreState
            .initialize(players, Round.start)
            .copy(hands = handsOf(b1 holds (One of Red))),
          b1
        )
        val delayStarted = Promise[Unit]()
        val delayPromise = Promise[Unit]()
        val inbound = StubGameEnginePort.returning(GameState.Bidding(core, Bids.empty, b1))
        val inv = InvitationEvent.WaitingForBid(b1, 1, isFirstBid = true)
        val queue =
          InMemoryBotTaskQueuePort(polled = List(BotTaskEntry("4-0", BotTask(defaultLobbyId, inv))))
        val service = BotTurnService(
          AIService(StubAIPort(bid = Some(1)), inbound),
          InMemoryLobbyStatePort(lobby),
          inbound,
          queue,
          _ =>
            delayStarted.trySuccess(())
            delayPromise.future
        )

        val pollF = service.poll()
        for
          _ <- delayStarted.future
          _ = inbound.submittedActions shouldBe empty
          _ = queue.ackedIds shouldBe empty
          _ = delayPromise.success(())
          _ <- pollF
        yield
          inbound.submittedActions shouldBe List((defaultLobbyId, GameAction.PlaceBid(b1, 1)))
          queue.ackedIds shouldBe List("4-0")
