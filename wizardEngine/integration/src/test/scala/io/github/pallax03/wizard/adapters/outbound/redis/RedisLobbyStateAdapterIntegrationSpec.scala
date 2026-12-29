package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.{Future, Promise}

import io.vertx.redis.client.{Command, Request}

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.domain.lobby.*
import io.github.pallax03.wizard.presentation.domain.lobby.SystemEventCodecs.given
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*
import io.github.pallax03.wizard.util.FutureSyntax.*

import org.scalatest.EitherValues
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class RedisLobbyStateAdapterIntegrationSpec
    extends AsyncWordSpec
    with Matchers
    with EitherValues
    with RedisContainerSuite:

  private def newAdapter(): RedisLobbyStateAdapter = RedisLobbyStateAdapter(redisClient)

  "RedisLobbyStateAdapter (Redis Testcontainer)" should:
    "create a lobby via Lua CAS with positive TTL and publish joined SystemEvent" in:
      val lobbyId = freshLobbyId()
      val adapter = newAdapter()
      val pubSub = RedisPubSubAdapter(createRedisClient())
      val received = Promise[String]()

      for
        sub <- pubSub.subscribe(
          ChannelsKeys.pubSubLobbyChannel(lobbyId),
          msg => received.trySuccess(msg)
        )
        created <- adapter.upsertLobby(lobbyId): opt =>
          opt
            .getOrElse(Lobby.empty(lobbyId))
            .addPlayer("Alice", None, Some("sec-alice"))
            .map((p, l) => (p, l, Some(SystemEvent.joined(p.id))))
        ttl <- redisTtl(ChannelsKeys.lobby(lobbyId))
        rawEvent <- awaitPromise(received)
        _ <- sub.cancel()
      yield
        val player = created.value
        player.name shouldBe "Alice"
        ttl should be > 0L
        rawEvent.decodeAs[SystemEvent].value shouldBe SystemEvent.joined(player.id)

    "authenticate valid secrets and reject invalid secrets, missing keys, and corrupted JSON" in:
      val lobbyId = freshLobbyId()
      val corruptId = freshLobbyId()
      val adapter = newAdapter()

      for
        created <- adapter.upsertLobby(lobbyId): opt =>
          opt
            .getOrElse(Lobby.empty(lobbyId))
            .addPlayer("Alice", None, Some("good-secret"))
            .map((p, l) => (p, l, None))
        okAuth <- adapter.getAuthLobby(lobbyId, "good-secret")
        badAuth <- adapter.getAuthLobby(lobbyId, "wrong-secret")
        missing <- adapter.getLobby(freshLobbyId())
        _ <- redisClient
          .send(Request.cmd(Command.SET).arg(ChannelsKeys.lobby(corruptId)).arg("{not-json"))
          .asScala
        corrupt <- adapter.getLobby(corruptId)
      yield
        created.value.name shouldBe "Alice"
        okAuth.value._1.name shouldBe "Alice"
        badAuth shouldBe Left(LobbyError.NotAuthenticated)
        missing shouldBe Left(LobbyError.LobbyNotFound)
        corrupt shouldBe Left(LobbyError.LobbyNotFound)

    "skip Lua write and Pub/Sub broadcast when updateLobby leaves state unchanged" in:
      val lobbyId = freshLobbyId()
      val adapter = newAdapter()
      val pubSub = RedisPubSubAdapter(createRedisClient())
      val unexpected = Promise[String]()

      for
        _ <- adapter.upsertLobby(lobbyId): opt =>
          opt
            .getOrElse(Lobby.empty(lobbyId))
            .addPlayer("Host", None, Some("sec-host"))
            .map((p, l) => (p, l, None))
        sub <- pubSub.subscribe(
          ChannelsKeys.pubSubLobbyChannel(lobbyId),
          msg => unexpected.trySuccess(msg)
        )
        res <- adapter.updateLobby(lobbyId)(lobby =>
          Right(("unchanged", lobby, Some(SystemEvent.paused(lobby.players.head.id))))
        )
        _ <- delay(scala.concurrent.duration.DurationInt(150).millis)
        _ <- sub.cancel()
      yield
        res shouldBe Right("unchanged")
        unexpected.isCompleted shouldBe false

    "preserve all updates across concurrent Lua CAS retries without lost updates" in:
      val lobbyId = freshLobbyId()
      val adapter = newAdapter()
      val names = List("P1", "P2", "P3", "P4")

      for
        _ <- adapter.upsertLobby(lobbyId): opt =>
          opt
            .getOrElse(Lobby.empty(lobbyId))
            .addPlayer("Host", None, Some("sec-host"))
            .map((p, l) => (p, l, None))
        results <- Future.sequence:
          names.map: name =>
            adapter.updateLobby(lobbyId): lobby =>
              lobby.addPlayer(name, None, Some(s"sec-$name")).map((p, l) => (p.name, l, None))
        finalLobby <- adapter.getLobby(lobbyId)
      yield
        results.foreach(_.value should not be empty)
        finalLobby.value.players.map(_.name) should contain allElementsOf ("Host" :: names)
        finalLobby.value.players should have size 5

    "return ConcurrentModification when CAS conflict persists past MaxRetries" in:
      val lobbyId = freshLobbyId()
      val adapter = newAdapter()
      var sabotageCounter = 0

      for
        _ <- adapter.upsertLobby(lobbyId): opt =>
          opt
            .getOrElse(Lobby.empty(lobbyId))
            .addPlayer("Host", None, Some("sec-host"))
            .map((p, l) => (p, l, None))
        exhausted <- RedisSupport.casLoop[Either[LobbyError, Unit]](
          redisClient,
          ChannelsKeys.lobby(lobbyId),
          Future.successful(Left(LobbyError.ConcurrentModification)),
          attemptsLeft = RedisSupport.MaxRetries
        ): _ =>
          sabotageCounter += 1
          redisClient
            .send(
              Request
                .cmd(Command.SET)
                .arg(ChannelsKeys.lobby(lobbyId))
                .arg(s"""{"sabotage":$sabotageCounter}""")
            )
            .asScala
            .map(_ => Right((s"""{"candidate":$sabotageCounter}""", Right(()), () => Future.unit)))
      yield
        exhausted shouldBe Left(LobbyError.ConcurrentModification)
        sabotageCounter shouldBe RedisSupport.MaxRetries

    "deleteLobby removes persisted lobby state from Redis" in:
      val lobbyId = freshLobbyId()
      val adapter = newAdapter()

      for
        _ <- adapter.upsertLobby(lobbyId): opt =>
          opt
            .getOrElse(Lobby.empty(lobbyId))
            .addPlayer("Alice", None, Some("sec-a"))
            .map((p, l) => (p, l, None))
        before <- redisExists(ChannelsKeys.lobby(lobbyId))
        deleted <- adapter.deleteLobby(lobbyId)
        after <- adapter.getLobby(lobbyId)
      yield
        before shouldBe true
        deleted shouldBe Right(())
        after shouldBe Left(LobbyError.LobbyNotFound)
