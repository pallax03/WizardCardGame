package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.Promise
import scala.concurrent.duration.*

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.domain.lobby.ChatMessage
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.basic.gameplay.Round
import io.github.pallax03.wizard.domain.model.events.{InvitationEvent, LifecycleEvent}

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class RedisPubSubAdapterIntegrationSpec
    extends AsyncWordSpec
    with Matchers
    with RedisContainerSuite:

  "RedisPubSubAdapter (Redis Testcontainer)" should:
    "deliver raw publish/subscribe messages across real Redis connections" in:
      val channel = s"test:raw:${freshLobbyId()}"
      val publisher = RedisPubSubAdapter(redisClient)
      val subscriber = RedisPubSubAdapter(createRedisClient())
      val received = Promise[String]()

      for
        sub <- subscriber.subscribe(channel, msg => received.trySuccess(msg))
        _ <- publisher.publish(channel, """{"ping":"pong"}""")
        payload <- awaitPromise(received)
        _ <- sub.cancel()
      yield payload shouldBe """{"ping":"pong"}"""

    "enforce Fog of War by routing DestinationScoped events only to the target player" in:
      val lobbyId = freshLobbyId()
      val p1 = PlayerId(1)
      val p2 = PlayerId(2)
      val publisher = RedisPubSubAdapter(redisClient)
      val sub1Adapter = RedisPubSubAdapter(createRedisClient())
      val sub2Adapter = RedisPubSubAdapter(createRedisClient())

      val p1Public = Promise[String]()
      val p2Public = Promise[String]()
      val p1Private = Promise[String]()
      val p2PrivateLeak = Promise[String]()

      for
        s1 <- sub1Adapter.subscribePlayer(
          lobbyId,
          p1,
          msg =>
            if msg.contains("GameStarted") then p1Public.trySuccess(msg)
            else if msg.contains("WaitingForBid") then p1Private.trySuccess(msg)
        )
        s2 <- sub2Adapter.subscribePlayer(
          lobbyId,
          p2,
          msg =>
            if msg.contains("GameStarted") then p2Public.trySuccess(msg)
            else if msg.contains("WaitingForBid") then p2PrivateLeak.trySuccess(msg)
        )
        _ <- publisher.publishGameEvent(lobbyId, LifecycleEvent.GameStarted(List(p1, p2)))
        _ <- publisher.publishGameEvent(lobbyId, InvitationEvent.WaitingForBid(p1, Round.start))
        r1Pub <- awaitPromise(p1Public)
        r2Pub <- awaitPromise(p2Public)
        r1Priv <- awaitPromise(p1Private)
        _ <- delay(150.millis)
        _ <- s1.cancel()
        _ <- s2.cancel()
      yield
        r1Pub should include("GameStarted")
        r2Pub should include("GameStarted")
        r1Priv should include("WaitingForBid")
        p2PrivateLeak.isCompleted shouldBe false

    "route public chat to everyone and DMs exclusively to destinationId" in:
      val lobbyId = freshLobbyId()
      val p1 = PlayerId(1)
      val p2 = PlayerId(2)
      val publisher = RedisPubSubAdapter(redisClient)
      val sub1Adapter = RedisPubSubAdapter(createRedisClient())
      val sub2Adapter = RedisPubSubAdapter(createRedisClient())

      val p1Public = Promise[String]()
      val p2Public = Promise[String]()
      val p1Dm = Promise[String]()
      val p2DmLeak = Promise[String]()

      for
        s1 <- sub1Adapter.subscribePlayer(
          lobbyId,
          p1,
          msg =>
            if msg.contains("hello-all") then p1Public.trySuccess(msg)
            else if msg.contains("secret-dm") then p1Dm.trySuccess(msg)
        )
        s2 <- sub2Adapter.subscribePlayer(
          lobbyId,
          p2,
          msg =>
            if msg.contains("hello-all") then p2Public.trySuccess(msg)
            else if msg.contains("secret-dm") then p2DmLeak.trySuccess(msg)
        )
        _ <- publisher.publishChat(lobbyId, ChatMessage(p2, "hello-all"))
        _ <- publisher.publishChat(lobbyId, ChatMessage(p2, "secret-dm", destinationId = Some(p1)))
        _ <- awaitPromise(p1Public)
        _ <- awaitPromise(p2Public)
        dm <- awaitPromise(p1Dm)
        _ <- delay(150.millis)
        _ <- s1.cancel()
        _ <- s2.cancel()
      yield
        dm should include("secret-dm")
        p2DmLeak.isCompleted shouldBe false

    "reference-count subscriptions so cancelling one callback keeps the other active" in:
      val channel = ChannelsKeys.pubSubLobbyChannel(freshLobbyId())
      val publisher = RedisPubSubAdapter(redisClient)
      val subscriber = RedisPubSubAdapter(createRedisClient())

      val firstAfterCancel = Promise[String]()
      val secondAfterFirstCancel = Promise[String]()
      val secondAfterBothCancel = Promise[String]()
      @volatile var secondPhase = 1

      for
        sub1 <- subscriber.subscribe(channel, msg => firstAfterCancel.trySuccess(msg))
        sub2 <- subscriber.subscribe(
          channel,
          msg =>
            if secondPhase == 1 then secondAfterFirstCancel.trySuccess(msg)
            else secondAfterBothCancel.trySuccess(msg)
        )
        _ <- sub1.cancel()
        _ <- publisher.publish(channel, "msg-after-sub1-cancel")
        receivedBySub2 <- awaitPromise(secondAfterFirstCancel)
        _ <- delay(100.millis)
        firstLeaked = firstAfterCancel.isCompleted
        _ = secondPhase = 2
        _ <- sub2.cancel()
        _ <- publisher.publish(channel, "msg-after-both-cancel")
        _ <- delay(150.millis)
      yield
        receivedBySub2 shouldBe "msg-after-sub1-cancel"
        firstLeaked shouldBe false
        secondAfterBothCancel.isCompleted shouldBe false
