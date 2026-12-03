package io.github.pallax03.wizard.application.bot

import scala.concurrent.Future

import io.github.pallax03.wizard.engine.lobby.{BotTask, defaultLobbyId}
import io.github.pallax03.wizard.engine.model.basic.PlayerId
import io.github.pallax03.wizard.engine.model.core.{GameAction, GameActionError}
import io.github.pallax03.wizard.engine.model.events.{ActionEvent, InvitationEvent}
import io.github.pallax03.wizard.engine.ports.*

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class BotManagerVerticleSpec extends AsyncWordSpec with Matchers:

  private def newVerticle(
      taskQueue: BotTaskQueuePort = InMemoryBotTaskQueuePort(),
      actionResult: Future[Either[GameActionError, Unit]] = Future.successful(Right(()))
  ): (BotManagerVerticle, StubInboundPort) =
    val inbound = StubInboundPort(actionResult = actionResult)
    val verticle = BotManagerVerticle(
      StubAIPort(inbound),
      InMemoryLobbyStatePort(),
      inbound,
      taskQueue
    )
    (verticle, inbound)

  "BotManagerVerticle" when:
    "polling and reclaiming tasks" should:
      "ack non-invitation tasks immediately without invoking InboundPort" in:
        val p1 = PlayerId(1)
        val nonInvitation = BotTaskEntry(
          "1-0",
          BotTask(defaultLobbyId, ActionEvent.BidPlaced(p1, 1))
        )
        val queue =
          InMemoryBotTaskQueuePort(polled = List(nonInvitation), reclaimed = List(nonInvitation))
        val (verticle, inbound) = newVerticle(queue)

        for
          _ <- verticle.poll()
          _ <- verticle.reclaim()
        yield
          queue.pollCalls should have size 1
          queue.reclaimCalls should have size 1
          queue.ackedIds shouldBe List("1-0", "1-0")
          inbound.submittedActions shouldBe empty

    "submitting bot actions with fallback" should:
      "submit the chosen action cleanly when accepted" in:
        val p1 = PlayerId(1)
        val (verticle, inbound) = newVerticle()
        val inv = InvitationEvent.WaitingForBid(p1, 1, isFirstBid = true)
        val action = GameAction.PlaceBid(p1, 1)

        verticle
          .submitWithFallback(defaultLobbyId, inv, action)
          .map: _ =>
            inbound.submittedActions shouldBe List((defaultLobbyId, action))
            inbound.forcedFallbacks shouldBe empty

      "force fallback when InboundPort rejects the submitted action" in:
        val p1 = PlayerId(1)
        val (verticle, inbound) =
          newVerticle(actionResult =
            Future.successful(Left(GameActionError.NotYourTurn(PlayerId(2))))
          )
        val inv = InvitationEvent.WaitingForBid(p1, 1, isFirstBid = true)
        val action = GameAction.PlaceBid(p1, 1)

        verticle
          .submitWithFallback(defaultLobbyId, inv, action)
          .map: _ =>
            inbound.submittedActions shouldBe List((defaultLobbyId, action))
            inbound.forcedFallbacks shouldBe List((defaultLobbyId, p1))

    "computing bot turn delays" should:
      "include the recap delay for lead cards, opening bids after round 1, and trump choice" in:
        val (verticle, _) = newVerticle()
        val p1 = PlayerId(1)
        verticle.computeDelay(InvitationEvent.WaitingForCard(p1, Nil, isTableEmpty = true)) should
          be >= 5800
        verticle.computeDelay(InvitationEvent.WaitingForCard(p1, Nil, isTableEmpty = false)) should
          be < 5000
        verticle.computeDelay(InvitationEvent.WaitingForBid(p1, 2, isFirstBid = true)) should
          be >= 5800
        verticle.computeDelay(InvitationEvent.WaitingForBid(p1, 2, isFirstBid = false)) should
          be < 5000
        verticle.computeDelay(InvitationEvent.WaitingForTrump(p1)) should be >= 5800
