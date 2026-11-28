package io.github.pallax03.wizard.engine.adapters.redis

import scala.collection.mutable
import scala.concurrent.{Future, Promise}

import io.circe.parser.parse

import io.github.pallax03.wizard.engine.lobby.*
import io.github.pallax03.wizard.engine.model.basic.PlayerId
import io.github.pallax03.wizard.engine.model.basic.cards.Card
import io.github.pallax03.wizard.engine.model.core.state.ServerCoreState
import io.github.pallax03.wizard.engine.model.events.*
import io.github.pallax03.wizard.engine.ports.{LobbyStatePort, PubSubPort, Subscription}
import io.github.pallax03.wizard.util.ChannelsKeys

import org.scalatest.concurrent.{Eventually, ScalaFutures}
import org.scalatest.matchers.should.Matchers
import org.scalatest.time.{Millis, Seconds, Span}
import org.scalatest.wordspec.AnyWordSpec

class TestRedisOutboundAdapter
    extends AnyWordSpec
    with Matchers
    with ScalaFutures
    with Eventually:

  given PatienceConfig = PatienceConfig(timeout = Span(2, Seconds), interval = Span(15, Millis))

  private class ControllablePubSubPort extends PubSubPort:
    val published = mutable.ListBuffer.empty[(String, String, Promise[Unit])]

    override def publish(channel: String, jsonMessage: String): Future[Unit] =
      if channel == ChannelsKeys.TURN_EVENTS_CHANNEL then Future.unit
      else
        val action = parse(jsonMessage).toOption
          .flatMap(_.hcursor.downField("event").downField("action").as[String].toOption)
          .getOrElse("")
        val promise = Promise[Unit]()
        published.addOne((channel, action, promise))
        promise.future

    override def subscribe(channel: String, onMessage: String => Unit): Future[Subscription] =
      Future.successful(() => Future.unit)

  private class InMemoryLobbyStatePort(initialLobby: Lobby) extends LobbyStatePort:
    var currentLobby: Lobby = initialLobby

    override def getLobby(lobbyId: LobbyId): Future[Either[LobbyError, Lobby]] =
      Future.successful(Right(currentLobby))

    override def getAuthLobby(
        lobbyId: LobbyId,
        secret: String
    ): Future[Either[LobbyError, (Player, Lobby)]] =
      Future.successful(Left(LobbyError.NotAuthenticated))

    override def updateLobby[A](lobbyId: LobbyId)(
        f: Lobby => Either[LobbyError, (A, Lobby, Option[SystemEvent])]
    ): Future[Either[LobbyError, A]] =
      Future.successful(f(currentLobby).map { case (res, nextLobby, _) =>
        currentLobby = nextLobby
        res
      })

    override def deleteLobby(lobbyId: LobbyId): Future[Either[LobbyError, Unit]] =
      Future.successful(Right(()))

    override def addPlayer(
        lobbyId: LobbyId,
        name: String,
        difficulty: Option[BotsDifficulty],
        secret: Option[String]
    ): Future[Either[LobbyError, Player]] =
      Future.successful(Left(LobbyError.Full))

    override def setPlayerOnlineStatus(
        lobbyId: LobbyId,
        playerId: PlayerId,
        isOnline: Boolean
    ): Future[Option[LobbyStatus]] =
      Future.successful(Some(currentLobby.status))

    override def clearPlayerStrikes(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
      Future.unit

    override def incrementPlayerStrikes(lobbyId: LobbyId, playerId: PlayerId): Future[Int] =
      Future.successful(0)

  private def createAdapter(status: LobbyStatus = LobbyStatus.IN_GAME) =
    val p1 = PlayerId(1)
    val p2 = PlayerId(2)
    val p3 = PlayerId(3)
    val lobbyId = LobbyId("lobby-230")
    val lobby = Lobby(
      uuid = lobbyId,
      players = List(
        Player.human(p1, "Alice", Some("s1")),
        Player.human(p2, "Bob", Some("s2")),
        Player.human(p3, "Carol", Some("s3"))
      ),
      status = status,
      configuration = GameConfiguration()
    )
    val pubSub = ControllablePubSubPort()
    val lobbyPort = InMemoryLobbyStatePort(lobby)
    val adapter = RedisOutboundAdapter(pubSub, StubRedis(), lobbyPort)
    (lobbyId, p1, p2, p3, pubSub, lobbyPort, adapter)

  private def drainSequentially(
      pubSub: ControllablePubSubPort,
      expectedCount: Int
  ): List[String] =
    (0 until expectedCount).map { idx =>
      eventually:
        pubSub.published.size shouldBe (idx + 1)
      val (_, action, promise) = pubSub.published(idx)
      promise.success(())
      action
    }.toList

  "RedisOutboundAdapter.publish" should:
    "publish trick completion events strictly sequentially in FIFO order" in:
      val (lobbyId, p1, _, _, pubSub, _, adapter) = createAdapter()
      val card = Card.Wizard(1)
      val events: List[WizardEvent] = List(
        ActionEvent.CardPlayed(p1, card, Some(card), None),
        ProgressEvent.TrickWon(p1, 1, List(card)),
        ProgressEvent.TurnOf(p1, "PlayCard"),
        InvitationEvent.WaitingForCard(p1, List(card), isTableEmpty = true)
      )

      val publishFuture = adapter.publish(lobbyId, events*)

      eventually:
        pubSub.published.size shouldBe 1
      pubSub.published.head._2 shouldBe "CardPlayed"

      val publishedActions = drainSequentially(pubSub, events.size)
      publishFuture.futureValue
      publishedActions shouldBe List("CardPlayed", "TrickWon", "TurnOf", "WaitingForCard")

    "publish final round events sequentially and mark lobby FINISHED on GameEnded" in:
      val (lobbyId, p1, p2, p3, pubSub, lobbyPort, adapter) = createAdapter()
      val players = List(p1, p2, p3)
      val scoreboard = ServerCoreState.initialize(players, 1).scoreboard
      val card = Card.Jester(1)
      val events: List[WizardEvent] = List(
        ActionEvent.CardPlayed(p1, card, Some(card), None),
        ProgressEvent.TrickWon(p1, 1, List(card)),
        ProgressEvent.RoundScored(players, scoreboard),
        LifecycleEvent.GameEnded(players, scoreboard)
      )

      val publishFuture = adapter.publish(lobbyId, events*)
      val publishedActions = drainSequentially(pubSub, events.size)
      publishFuture.futureValue

      publishedActions shouldBe List("CardPlayed", "TrickWon", "RoundScored", "GameEnded")
      lobbyPort.currentLobby.status shouldBe LobbyStatus.FINISHED
