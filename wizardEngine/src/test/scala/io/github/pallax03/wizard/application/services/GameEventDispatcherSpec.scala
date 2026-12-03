package io.github.pallax03.wizard.application.services

import scala.collection.mutable
import scala.concurrent.{Future, Promise}

import io.github.pallax03.wizard.application.ports.outbound.{PubSubPort, Subscription}
import io.github.pallax03.wizard.application.ports.{
  InMemoryBotTaskQueuePort,
  InMemoryLobbyStatePort,
  InMemoryTurnTimerPort
}
import io.github.pallax03.wizard.domain.lobby.*
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.core.state.ServerCoreState
import io.github.pallax03.wizard.domain.model.events.*

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class GameEventDispatcherSpec extends AsyncWordSpec with Matchers:

  private class ControllablePubSubPort extends PubSubPort:
    private val queue = mutable.Queue.empty[(LobbyId, WizardEvent, Promise[Unit])]
    private val waiters = mutable.Queue.empty[Promise[(LobbyId, WizardEvent, Promise[Unit])]]

    override def publish(channel: String, jsonMessage: String): Future[Unit] = Future.unit
    override def publishPresence(lobbyId: LobbyId): Future[Unit] = Future.unit
    override def publishChat(lobbyId: LobbyId, msg: ChatMessage): Future[Unit] = Future.unit

    override def publishGameEvent(lobbyId: LobbyId, event: WizardEvent): Future[Unit] =
      val promise = Promise[Unit]()
      val item = (lobbyId, event, promise)
      val waiterOpt = synchronized:
        if waiters.nonEmpty then Some(waiters.dequeue())
        else
          queue.enqueue(item)
          None
      waiterOpt.foreach(_.success(item))
      promise.future

    def awaitNextPublish(): Future[(LobbyId, WizardEvent, Promise[Unit])] =
      synchronized:
        if queue.nonEmpty then Future.successful(queue.dequeue())
        else
          val p = Promise[(LobbyId, WizardEvent, Promise[Unit])]()
          waiters.enqueue(p)
          p.future

    override def subscribe(channel: String, onMessage: String => Unit): Future[Subscription] =
      Future.successful(() => Future.unit)

    override def subscribePlayer(
        lobbyId: LobbyId,
        playerId: PlayerId,
        onMessage: String => Unit
    )(using scala.concurrent.ExecutionContext): Future[Subscription] =
      Future.successful(() => Future.unit)

  private def createDispatcher(
      players: List[Player] = List(
        Player.human(PlayerId(1), "Alice", Some("s1")),
        Player.human(PlayerId(2), "Bob", Some("s2")),
        Player.human(PlayerId(3), "Carol", Some("s3"))
      ),
      status: LobbyStatus = LobbyStatus.IN_GAME
  ) =
    val lobbyId = LobbyId("lobby-230")
    val lobby = Lobby(
      uuid = lobbyId,
      players = players,
      status = status,
      configuration = GameConfiguration()
    )
    val pubSub = ControllablePubSubPort()
    val lobbyPort = InMemoryLobbyStatePort(lobby)
    val botQueue = InMemoryBotTaskQueuePort()
    val turnTimer = InMemoryTurnTimerPort()
    val dispatcher = GameEventDispatcher(pubSub, lobbyPort, botQueue, turnTimer)
    (lobbyId, pubSub, lobbyPort, botQueue, turnTimer, dispatcher)

  private def drainSequentially(
      pubSub: ControllablePubSubPort,
      expectedCount: Int
  ): Future[List[WizardEvent]] =
    (0 until expectedCount).foldLeft(Future.successful(List.empty[WizardEvent])) { (accF, _) =>
      for
        acc <- accF
        (_, ev, promise) <- pubSub.awaitNextPublish()
      yield
        promise.success(())
        acc :+ ev
    }

  "GameEventDispatcher.publish" should:
    "publish trick completion events strictly sequentially in FIFO order and notify turn timer" in:
      val (lobbyId, pubSub, _, botQueue, turnTimer, dispatcher) = createDispatcher()
      val p1 = PlayerId(1)
      val card = Card.Wizard(1)
      val inv = InvitationEvent.WaitingForCard(p1, List(card), isTableEmpty = true)
      val events: List[WizardEvent] = List(
        ActionEvent.CardPlayed(p1, card, Some(card), None),
        ProgressEvent.TrickWon(p1, 1, List(card)),
        ProgressEvent.TurnOf(p1, "PlayCard"),
        inv
      )

      val publishFuture = dispatcher.publish(lobbyId, events*)
      for
        published <- drainSequentially(pubSub, events.size)
        _ <- publishFuture
      yield
        published shouldBe events
        turnTimer.notifiedTurns shouldBe List((lobbyId, p1))
        botQueue.enqueuedTasks shouldBe empty

    "enqueue bot task when InvitationEvent targets a bot seat" in:
      val p1 = PlayerId(1)
      val b2 = PlayerId(2)
      val b3 = PlayerId(3)
      val (lobbyId, pubSub, _, botQueue, turnTimer, dispatcher) = createDispatcher(
        players = List(
          Player.human(p1, "Alice", Some("s1")),
          Player.bot(b2, BotsDifficulty.Hard),
          Player.bot(b3, BotsDifficulty.Dumb)
        )
      )
      val inv = InvitationEvent.WaitingForBid(b2, 1, isFirstBid = true)

      val publishFuture = dispatcher.publish(lobbyId, inv)
      for
        _ <- drainSequentially(pubSub, 1)
        _ <- publishFuture
      yield
        botQueue.enqueuedTasks shouldBe List((lobbyId, inv))
        turnTimer.notifiedTurns shouldBe List((lobbyId, b2))

    "mark lobby FINISHED on GameEnded and reset to WAITING on GameCancelled" in:
      val (lobbyId, pubSub, lobbyPort, _, _, dispatcher) = createDispatcher()
      val players = List(PlayerId(1), PlayerId(2), PlayerId(3))
      val scoreboard = ServerCoreState.initialize(players, 1).scoreboard
      val ended = LifecycleEvent.GameEnded(players, scoreboard)
      val cancelled = LifecycleEvent.GameCancelled(Some("aborted"))

      val f1 = dispatcher.publish(lobbyId, ended)
      for
        _ <- drainSequentially(pubSub, 1)
        _ <- f1
        statusAfterEnd = lobbyPort.currentLobby(lobbyId).map(_.status)
        f2 = dispatcher.publish(lobbyId, cancelled)
        _ <- drainSequentially(pubSub, 1)
        _ <- f2
        statusAfterCancel = lobbyPort.currentLobby(lobbyId).map(_.status)
      yield
        statusAfterEnd shouldBe Some(LobbyStatus.FINISHED)
        statusAfterCancel shouldBe Some(LobbyStatus.WAITING)
