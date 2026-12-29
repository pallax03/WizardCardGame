package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.duration.*

import io.vertx.redis.client.{Command, Request}

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.basic.gameplay.Round
import io.github.pallax03.wizard.domain.model.events.InvitationEvent
import io.github.pallax03.wizard.util.FutureSyntax.*

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class RedisBotTaskQueueAdapterIntegrationSpec
    extends AsyncWordSpec
    with Matchers
    with RedisContainerSuite:

  private def resetStream() =
    redisClient
      .send(Request.cmd(Command.DEL).arg(ChannelsKeys.BOT_TASKS_STREAM))
      .asScala
      .map(_ => ())

  private def pendingCount() =
    redisClient
      .send(
        Request
          .cmd(Command.XPENDING)
          .arg(ChannelsKeys.BOT_TASKS_STREAM)
          .arg(ChannelsKeys.BOT_CONSUMER_GROUP)
      )
      .asScala
      .map(_.get(0).toLong)

  "RedisBotTaskQueueAdapter (Redis Testcontainer)" should:
    "initialize consumer group idempotently across repeated init calls" in:
      val queue = RedisBotTaskQueueAdapter(redisClient, "bot-init")
      for
        _ <- resetStream()
        _ <- queue.init()
        _ <- queue.init()
        exists <- redisExists(ChannelsKeys.BOT_TASKS_STREAM)
      yield exists shouldBe true

    "enqueue, poll, and ack BotTask entries clearing pending count" in:
      val lobbyId = freshLobbyId()
      val invitation = InvitationEvent.WaitingForBid(PlayerId(2), Round.start)
      val queue = RedisBotTaskQueueAdapter(redisClient, "bot-worker-1")

      for
        _ <- resetStream()
        _ <- queue.init()
        _ <- queue.enqueue(lobbyId, invitation)
        entries <- queue.poll(10)
        pendingBeforeAck <- pendingCount()
        _ <- queue.ack(entries.head.id)
        pendingAfterAck <- pendingCount()
      yield
        entries should have size 1
        entries.head.task.lobbyId shouldBe lobbyId
        entries.head.task.invitation shouldBe invitation
        pendingBeforeAck shouldBe 1L
        pendingAfterAck shouldBe 0L

    "partition tasks across competing consumers without duplicates" in:
      val queueA = RedisBotTaskQueueAdapter(redisClient, "consumer-a")
      val queueB = RedisBotTaskQueueAdapter(createRedisClient(), "consumer-b")
      val lobbies = (1 to 4).toList.map(_ => freshLobbyId())

      for
        _ <- resetStream()
        _ <- queueA.init()
        _ <- scala.concurrent.Future.traverse(lobbies)(id =>
          queueA.enqueue(id, InvitationEvent.WaitingForBid(PlayerId(1), Round.start))
        )
        batchA <- queueA.poll(2)
        batchB <- queueB.poll(2)
        _ <- scala.concurrent.Future.traverse(batchA)(e => queueA.ack(e.id))
        _ <- scala.concurrent.Future.traverse(batchB)(e => queueB.ack(e.id))
      yield
        batchA should have size 2
        batchB should have size 2
        val deliveredIds = (batchA ++ batchB).map(_.task.lobbyId)
        deliveredIds.distinct should contain theSameElementsAs lobbies

    "reclaim idle pending tasks from a stalled consumer via XAUTOCLAIM" in:
      val lobbyId = freshLobbyId()
      val deadConsumer = RedisBotTaskQueueAdapter(redisClient, "dead-consumer")
      val liveConsumer = RedisBotTaskQueueAdapter(createRedisClient(), "live-consumer")

      for
        _ <- resetStream()
        _ <- deadConsumer.init()
        _ <- deadConsumer.enqueue(lobbyId, InvitationEvent.WaitingForBid(PlayerId(3), Round.start))
        polled <- deadConsumer.poll(10)
        _ <- delay(120.millis)
        reclaimed <- liveConsumer.reclaim(idleMs = 50L, batchSize = 10)
        _ <- liveConsumer.ack(reclaimed.head.id)
        pendingAfter <- pendingCount()
      yield
        polled should have size 1
        reclaimed.map(_.id) shouldBe polled.map(_.id)
        reclaimed.head.task.lobbyId shouldBe lobbyId
        pendingAfter shouldBe 0L

    "recreate missing consumer group cleanly on NOGROUP during poll" in:
      val lobbyId = freshLobbyId()
      val queue = RedisBotTaskQueueAdapter(redisClient, "bot-recover")

      for
        _ <- resetStream()
        initialPoll <- queue.poll(10)
        _ <- queue.enqueue(lobbyId, InvitationEvent.WaitingForBid(PlayerId(1), Round.start))
        afterRecovery <- queue.poll(10)
      yield
        initialPoll shouldBe empty
        afterRecovery should have size 1
        afterRecovery.head.task.lobbyId shouldBe lobbyId
