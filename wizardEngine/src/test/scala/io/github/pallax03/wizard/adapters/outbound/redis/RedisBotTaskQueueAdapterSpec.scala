package io.github.pallax03.wizard.adapters.outbound.redis

import io.vertx.core.Future as VertxFuture
import io.vertx.redis.client.{Command, Response}

import io.github.pallax03.wizard.adapters.ChannelsKeys

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class RedisBotTaskQueueAdapterSpec extends AsyncWordSpec with Matchers:

  private def newAdapter(
      handler: (Command, List[String]) => VertxFuture[Response] = (_, _) =>
        VertxFuture.succeededFuture(null)
  ): (RedisBotTaskQueueAdapter, StubRedis) =
    val redis = StubRedis(handler)
    val adapter = RedisBotTaskQueueAdapter(redis, "bot-test")
    (adapter, redis)

  "RedisBotTaskQueueAdapter" when:
    "ensuring consumer group" should:
      "issue XGROUP CREATE with MKSTREAM and the requested start ID" in:
        val (adapter, redis) = newAdapter()
        adapter
          .init()
          .map: _ =>
            redis.commands shouldBe List(
              (
                Command.XGROUP,
                List(
                  "CREATE",
                  ChannelsKeys.BOT_TASKS_STREAM,
                  ChannelsKeys.BOT_CONSUMER_GROUP,
                  "$",
                  "MKSTREAM"
                )
              )
            )

      "treat BUSYGROUP errors as idempotent success" in:
        val (adapter, _) = newAdapter: (cmd, _) =>
          if cmd == Command.XGROUP then
            VertxFuture.failedFuture(
              new RuntimeException("BUSYGROUP Consumer Group name already exists")
            )
          else VertxFuture.succeededFuture(null)

        adapter.init().map(_ shouldBe ())

      "propagate non-BUSYGROUP Redis failures" in:
        val (adapter, _) = newAdapter: (cmd, _) =>
          if cmd == Command.XGROUP then
            VertxFuture.failedFuture(new RuntimeException("ERR connection refused"))
          else VertxFuture.succeededFuture(null)

        recoverToExceptionIf[RuntimeException](adapter.init()).map: err =>
          err.getMessage should include("connection refused")

    "polling and reclaiming stream tasks" should:
      "recreate the missing consumer group from ID 0 when poll receives NOGROUP" in:
        val (adapter, redis) = newAdapter: (cmd, _) =>
          if cmd == Command.XREADGROUP then
            VertxFuture.failedFuture(
              new RuntimeException(
                "NOGROUP No such key 'bot:tasks' or consumer group 'bot_workers' in XREADGROUP with GROUP option"
              )
            )
          else VertxFuture.succeededFuture(null)

        adapter
          .poll(10)
          .map: entries =>
            entries shouldBe empty
            redis.commands.map(_._1) shouldBe List(Command.XREADGROUP, Command.XGROUP)
            redis.commands.last._2 shouldBe List(
              "CREATE",
              ChannelsKeys.BOT_TASKS_STREAM,
              ChannelsKeys.BOT_CONSUMER_GROUP,
              "0",
              "MKSTREAM"
            )

      "recreate the missing consumer group from ID 0 when reclaim receives NOGROUP" in:
        val (adapter, redis) = newAdapter: (cmd, _) =>
          if cmd == Command.XAUTOCLAIM then
            VertxFuture.failedFuture(new RuntimeException("NOGROUP No such consumer group"))
          else VertxFuture.succeededFuture(null)

        adapter
          .reclaim(15_000L, 10)
          .map: entries =>
            entries shouldBe empty
            redis.commands.map(_._1) shouldBe List(Command.XAUTOCLAIM, Command.XGROUP)
            redis.commands.last._2 shouldBe List(
              "CREATE",
              ChannelsKeys.BOT_TASKS_STREAM,
              ChannelsKeys.BOT_CONSUMER_GROUP,
              "0",
              "MKSTREAM"
            )

      "succeed cleanly when concurrent replica already recreated the group (BUSYGROUP)" in:
        val (adapter, redis) = newAdapter: (cmd, _) =>
          cmd match
            case Command.XREADGROUP =>
              VertxFuture.failedFuture(new RuntimeException("NOGROUP stream missing"))
            case Command.XGROUP =>
              VertxFuture.failedFuture(
                new RuntimeException("BUSYGROUP Consumer Group name already exists")
              )
            case _ => VertxFuture.succeededFuture(null)

        adapter
          .poll(10)
          .map: entries =>
            entries shouldBe empty
            redis.commands.map(_._1) shouldBe List(Command.XREADGROUP, Command.XGROUP)

      "not attempt group recreation on non-NOGROUP Redis errors" in:
        val (adapter, redis) = newAdapter: (_, _) =>
          VertxFuture.failedFuture(new RuntimeException("ERR timeout"))

        for
          p <- adapter.poll(10)
          r <- adapter.reclaim(15_000L, 10)
        yield
          p shouldBe empty
          r shouldBe empty
          redis.commands.map(_._1) shouldBe List(Command.XREADGROUP, Command.XAUTOCLAIM)

      "swallow non-BUSYGROUP recreation errors cleanly without retrying in a tight loop" in:
        val (adapter, redis) = newAdapter: (cmd, _) =>
          cmd match
            case Command.XREADGROUP =>
              VertxFuture.failedFuture(new RuntimeException("NOGROUP missing"))
            case Command.XGROUP =>
              VertxFuture.failedFuture(new RuntimeException("ERR Redis unavailable"))
            case _ => VertxFuture.succeededFuture(null)

        adapter
          .poll(10)
          .map: entries =>
            entries shouldBe empty
            redis.commands.map(_._1) shouldBe List(Command.XREADGROUP, Command.XGROUP)

    "matching Redis group error messages" should:
      "handle null exception messages safely" in:
        val noMessage = new RuntimeException()
        RedisBotTaskQueueAdapter.isNoGroupError(noMessage) shouldBe false
        RedisBotTaskQueueAdapter.isBusyGroupError(noMessage) shouldBe false
