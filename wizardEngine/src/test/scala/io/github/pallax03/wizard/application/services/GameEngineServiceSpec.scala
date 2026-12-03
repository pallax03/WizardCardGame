package io.github.pallax03.wizard.application.services

import scala.concurrent.Future

import io.github.pallax03.wizard.application.ports.outbound.{
  InMemoryGameEventPort,
  InMemoryGameStateRepository,
  InMemoryTurnTimerPort
}
import io.github.pallax03.wizard.domain.lobby.{GameConfiguration, defaultLobbyId}
import io.github.pallax03.wizard.domain.model.basic.*
import io.github.pallax03.wizard.domain.model.basic.bidding.Bids
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.basic.gameplay.Round
import io.github.pallax03.wizard.domain.model.core.*
import io.github.pallax03.wizard.domain.model.core.state.{
  GameState,
  PlayerGameState,
  ServerCoreState,
  ServerGameState
}
import io.github.pallax03.wizard.domain.model.events.LifecycleEvent

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class GameEngineServiceSpec extends AsyncWordSpec with Matchers:

  private val p1 = PlayerId(1)
  private val p2 = PlayerId(2)
  private val p3 = PlayerId(3)
  private val players = List(p1, p2, p3)
  private val baseCore = ServerCoreState
    .initialize(players, Round.start)
    .copy(hands = handsOf(p1 holds (One of Red), p2 holds (Two of Blue), p3 holds (Three of Green)))
  private val p1BiddingState: ServerGameState = GameState.Bidding(baseCore, Bids.empty, p1)
  private val p2BiddingState: ServerGameState =
    GameState.Bidding(baseCore, Bids.empty + (p1 -> 0), p2)

  private def newHarness(
      repo: InMemoryGameStateRepository = InMemoryGameStateRepository(),
      fallbackMove: Option[(PlayerGameState, PlayerId) => Option[GameAction]] = None
  ): (
      GameEngineService,
      InMemoryGameStateRepository,
      InMemoryGameEventPort,
      InMemoryTurnTimerPort
  ) =
    val events = InMemoryGameEventPort()
    val timer = InMemoryTurnTimerPort()
    val service = fallbackMove match
      case Some(fb) => GameEngineService(repo, events, timer, fb)
      case None     => GameEngineService(repo, events, timer)
    (service, repo, events, timer)

  "GameEngineService" when:
    "managing game lifecycle" should:
      "startGame, save initial state, and publish initial events" in:
        val (service, repo, events, _) = newHarness()
        service
          .startGame(defaultLobbyId, players, GameConfiguration())
          .map: _ =>
            repo.currentState(defaultLobbyId) shouldBe defined
            events.allEvents.headOption shouldBe Some(LifecycleEvent.GameStarted(players))

      "resumeGame and publish GameResumed with pending invitations" in:
        val (service, _, events, _) = newHarness(InMemoryGameStateRepository(Some(p1BiddingState)))
        service
          .resumeGame(defaultLobbyId)
          .map: _ =>
            events.allEvents.headOption shouldBe Some(LifecycleEvent.GameResumed(players))
            events.allEvents should have size 2

      "deleteGame and clear state, checkpoint, and publish GameCancelled" in:
        val repo = InMemoryGameStateRepository(Some(p1BiddingState), Some(p1BiddingState))
        val (service, _, events, _) = newHarness(repo)
        service
          .deleteGame(defaultLobbyId)
          .map: _ =>
            repo.currentState(defaultLobbyId) shouldBe None
            repo.currentCheckpoint(defaultLobbyId) shouldBe None
            events.allEvents shouldBe List(LifecycleEvent.GameCancelled(None))

    "handling forceFallbackAction" should:
      "apply a legal fallback move via CAS, clear the turn timer, and publish events" in:
        val repo = InMemoryGameStateRepository(Some(p1BiddingState))
        val (service, _, events, timer) = newHarness(repo)

        service
          .forceFallbackAction(defaultLobbyId, p1)
          .map: _ =>
            repo.casAttempts shouldBe 1
            timer.clearedTurnTimers shouldBe List((defaultLobbyId, p1))
            events.batches should have size 1
            repo.currentState(defaultLobbyId) should not be Some(p1BiddingState)

      "recover from checkpoint with RecoveredGameException when fallback produces an illegal move" in:
        val repo = InMemoryGameStateRepository(
          initialState = Some(p1BiddingState),
          initialCheckpoint = Some(p1BiddingState)
        )
        val (service, _, events, _) =
          newHarness(repo, Some((_, pid) => Some(GameAction.PlaceBid(pid, 99))))

        recoverToSucceededIf[RecoveredGameException](
          service.forceFallbackAction(defaultLobbyId, p1)
        ).map: _ =>
          repo.currentCheckpoint(defaultLobbyId) shouldBe None
          events.allEvents.headOption shouldBe Some(LifecycleEvent.StateRecovered)

      "abort with AbortedGameException when state is corrupted and checkpoint is missing" in:
        val repo = InMemoryGameStateRepository(
          corruptedOnGet = Some(GameException.CorruptedState("bad json"))
        )
        val (service, _, events, _) = newHarness(repo)

        recoverToSucceededIf[AbortedGameException](
          service.forceFallbackAction(defaultLobbyId, p1)
        ).map: _ =>
          events.allEvents shouldBe List(
            LifecycleEvent.GameCancelled(Some("Corrupted state: bad json"))
          )

      "ignore benign NotYourTurn and InvalidAction races without triggering recovery" in:
        val (s1, _, e1, _) = newHarness(
          InMemoryGameStateRepository(Some(p1BiddingState)),
          Some((_, _) => Some(GameAction.PlaceBid(p2, 0)))
        )
        val (s2, _, e2, _) = newHarness(
          InMemoryGameStateRepository(Some(p1BiddingState)),
          Some((_, pid) => Some(GameAction.ResolveTrumpColor(pid, Card.Color.Red)))
        )

        for
          _ <- s1.forceFallbackAction(defaultLobbyId, p1)
          _ <- s2.forceFallbackAction(defaultLobbyId, p1)
        yield
          e1.batches shouldBe empty
          e2.batches shouldBe empty

      "retry cleanly when a concurrent human move wins the CAS race" in:
        val repo = InMemoryGameStateRepository(
          initialState = Some(p1BiddingState),
          conflictReplacement = Some(p2BiddingState)
        )
        val (service, _, events, timer) = newHarness(repo)

        service
          .forceFallbackAction(defaultLobbyId, p1)
          .map: _ =>
            repo.getCalls shouldBe 2
            events.batches shouldBe empty
            timer.clearedTurnTimers shouldBe empty

    "handling submitAction and absent game state" should:
      "retry on CAS conflict and reject the stale move with NotYourTurn instead of overwriting" in:
        val repo = InMemoryGameStateRepository(
          initialState = Some(p1BiddingState),
          conflictReplacement = Some(p2BiddingState)
        )
        val (service, _, events, _) = newHarness(repo)

        service
          .submitAction(defaultLobbyId, GameAction.PlaceBid(p1, 0))
          .map: res =>
            res shouldBe Left(GameActionError.NotYourTurn(p2))
            repo.getCalls shouldBe 2
            events.batches shouldBe empty

      "succeed cleanly when game state is absent" in:
        val (service, _, events, _) = newHarness()

        for
          submitRes <- service.submitAction(defaultLobbyId, GameAction.PlaceBid(p1, 0))
          _ <- service.forceFallbackAction(defaultLobbyId, p1)
        yield
          submitRes shouldBe Right(())
          events.batches shouldBe empty
