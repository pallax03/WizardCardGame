package io.github.pallax03.wizard.engine.adapters.redis

import io.vertx.core.Future as VertxFuture
import io.vertx.core.buffer.Buffer
import io.vertx.redis.client.impl.types.{BulkType, NumberType}
import io.vertx.redis.client.{Command, Response}

import io.github.pallax03.wizard.codecs.engine.lobby.LobbyCodecs.given
import io.github.pallax03.wizard.codecs.syntax.CodecSyntax.*
import io.github.pallax03.wizard.engine.lobby.*
import io.github.pallax03.wizard.engine.model.basic.PlayerId

import org.scalatest.EitherValues
import org.scalatest.concurrent.ScalaFutures
import org.scalatest.matchers.should.Matchers
import org.scalatest.time.{Millis, Seconds, Span}
import org.scalatest.wordspec.AnyWordSpec

class TestRedisLobbyStateAdapter
    extends AnyWordSpec
    with Matchers
    with ScalaFutures
    with EitherValues:

  given PatienceConfig = PatienceConfig(timeout = Span(2, Seconds), interval = Span(15, Millis))

  private def bulk(s: String): Response = BulkType.create(Buffer.buffer(s), false)
  private def num(n: Long): Response = NumberType.create(n)

  private val sampleLobby: Lobby =
    (human(PlayerId(1)) - human(PlayerId(2)) - bot(PlayerId(3))).asLobby(LobbyStatus.IN_GAME)

  "RedisLobbyStateAdapter" should:
    "create a lobby via CAS when addPlayer is called on a missing key and publish joined event" in:
      val redis = new StubRedis((cmd, _) =>
        cmd match
          case Command.GET     => VertxFuture.succeededFuture(null)
          case Command.EVAL    => VertxFuture.succeededFuture(num(1L))
          case Command.PUBLISH => VertxFuture.succeededFuture(num(1L))
          case _               => VertxFuture.succeededFuture(null)
      )
      val adapter = RedisLobbyStateAdapter(redis)

      val player = adapter
        .upsertLobby(defaultLobbyId)(opt =>
          opt
            .getOrElse(Lobby.empty(defaultLobbyId))
            .addPlayer("Alice", None, Some("sec-1"))
            .map((p, l) => (p, l, Some(SystemEvent.joined(p.id))))
        )
        .futureValue
        .value
      player.name shouldBe "Alice"

      val evalCmds = redis.commands.filter(_._1 == Command.EVAL)
      evalCmds should have size 1
      evalCmds.head._2(3) shouldBe ""
      redis.commands.exists(_._1 == Command.PUBLISH) shouldBe true

    "skip Redis write and event publishing when updateLobby produces an identical state" in:
      val raw = sampleLobby.toJson
      val redis = new StubRedis((cmd, _) =>
        cmd match
          case Command.GET => VertxFuture.succeededFuture(bulk(raw))
          case _           => VertxFuture.succeededFuture(null)
      )
      val adapter = RedisLobbyStateAdapter(redis)

      val result = adapter
        .updateLobby(defaultLobbyId)(lobby =>
          Right(("ok", lobby, Some(SystemEvent.paused(lobby.players.head.id))))
        )
        .futureValue

      result shouldBe Right("ok")
      redis.commands.exists(_._1 == Command.EVAL) shouldBe false
      redis.commands.exists(_._1 == Command.PUBLISH) shouldBe false

    "update via CAS when updateLobby changes lobby state" in:
      val raw = sampleLobby.toJson
      val redis = new StubRedis((cmd, _) =>
        cmd match
          case Command.GET     => VertxFuture.succeededFuture(bulk(raw))
          case Command.EVAL    => VertxFuture.succeededFuture(num(1L))
          case Command.PUBLISH => VertxFuture.succeededFuture(num(1L))
          case _               => VertxFuture.succeededFuture(null)
      )
      val adapter = RedisLobbyStateAdapter(redis)

      val result = adapter
        .updateLobby(defaultLobbyId)(lobby =>
          Right(((), lobby.copy(status = LobbyStatus.PAUSED), None))
        )
        .futureValue

      result shouldBe Right(())
      val evalCmds = redis.commands.filter(_._1 == Command.EVAL)
      evalCmds should have size 1
      evalCmds.head._2(3) shouldBe raw
      evalCmds.head._2(4) should include("PAUSED")

    "return CAS_CONFLICT after MaxRetries failed CAS attempts" in:
      val raw = sampleLobby.toJson
      val redis = new StubRedis((cmd, _) =>
        cmd match
          case Command.GET  => VertxFuture.succeededFuture(bulk(raw))
          case Command.EVAL => VertxFuture.succeededFuture(num(0L))
          case _            => VertxFuture.succeededFuture(null)
      )
      val adapter = RedisLobbyStateAdapter(redis)

      val result = adapter
        .updateLobby(defaultLobbyId)(lobby =>
          Right(((), lobby.copy(status = LobbyStatus.PAUSED), None))
        )
        .futureValue

      result shouldBe Left(LobbyError.InternalServerError("CAS_CONFLICT"))
      redis.commands.count(_._1 == Command.EVAL) shouldBe RedisCasScripts.MaxRetries
