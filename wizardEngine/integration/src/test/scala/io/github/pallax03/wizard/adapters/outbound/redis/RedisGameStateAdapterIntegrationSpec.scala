package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.Future

import io.vertx.redis.client.{Command, Request}

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.application.ports.{InMemoryGameEventPort, InMemoryTurnTimerPort}
import io.github.pallax03.wizard.application.services.GameEngineService
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.core.{
  AbortedGameException,
  GameEngine,
  RecoveredGameException
}
import io.github.pallax03.wizard.domain.model.events.LifecycleEvent
import io.github.pallax03.wizard.util.FutureSyntax.*

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class RedisGameStateAdapterIntegrationSpec
    extends AsyncWordSpec
    with Matchers
    with RedisContainerSuite:

  private val players = List(PlayerId(1), PlayerId(2), PlayerId(3))

  private def initialGameState = GameEngine.initializeGame(players).state

  "RedisGameStateAdapter (Redis Testcontainer)" should:
    "save, get, check TTL, and delete ServerGameState" in:
      val lobbyId = freshLobbyId()
      val adapter = RedisGameStateAdapter(redisClient)
      val state = initialGameState

      for
        _ <- adapter.save(lobbyId, state)
        loaded <- adapter.get(lobbyId)
        ttl <- redisTtl(ChannelsKeys.game(lobbyId))
        _ <- adapter.delete(lobbyId)
        afterDelete <- adapter.get(lobbyId)
      yield
        loaded shouldBe Some(state)
        ttl should be > 0L
        afterDelete shouldBe None

    "support updateWithCas onMissing, atomic commit with onCommit, and onExhausted" in:
      val lobbyId = freshLobbyId()
      val adapter = RedisGameStateAdapter(redisClient)
      val state = initialGameState
      val alternateState = GameEngine.initializeGame(players).state
      var committed = false
      var attempts = 0

      for
        missing <- adapter.updateWithCas(
          lobbyId,
          onMissing = Future.successful("missing"),
          onExhausted = Future.successful("exhausted")
        )(_ => Future.successful(Left("unexpected")))
        _ <- adapter.save(lobbyId, state)
        updated <- adapter.updateWithCas(
          lobbyId,
          onMissing = Future.successful("missing"),
          onExhausted = Future.successful("exhausted")
        )(current =>
          Future.successful(
            Right(
              (alternateState, s"ok:${current.playersIds.size}", () => Future { committed = true })
            )
          )
        )
        exhausted <- adapter.updateWithCas(
          lobbyId,
          onMissing = Future.successful("missing"),
          onExhausted = Future.successful("exhausted")
        )(_ =>
          attempts += 1
          val conflicting = GameEngine.initializeGame(players).state
          val next = GameEngine.initializeGame(players).state
          adapter
            .save(lobbyId, conflicting)
            .map(_ => Right((next, "never", () => Future.unit)))
        )
      yield
        missing shouldBe "missing"
        updated shouldBe "ok:3"
        committed shouldBe true
        exhausted shouldBe "exhausted"
        attempts shouldBe RedisSupport.MaxRetries

    "skip CAS write and onCommit when state is unchanged" in:
      val lobbyId = freshLobbyId()
      val adapter = RedisGameStateAdapter(redisClient)
      val state = initialGameState
      var committed = false

      for
        _ <- adapter.save(lobbyId, state)
        res <- adapter.updateWithCas(
          lobbyId,
          onMissing = Future.successful("missing"),
          onExhausted = Future.successful("exhausted")
        )(current =>
          Future.successful(Right((current, "unchanged", () => Future { committed = true })))
        )
      yield
        res shouldBe "unchanged"
        committed shouldBe false

    "save, get, and delete checkpoints with positive TTL" in:
      val lobbyId = freshLobbyId()
      val adapter = RedisGameStateAdapter(redisClient)
      val state = initialGameState

      for
        _ <- adapter.saveCheckpoint(lobbyId, state)
        loaded <- adapter.getCheckpoint(lobbyId)
        ttl <- redisTtl(ChannelsKeys.gameCheckpoint(lobbyId))
        _ <- adapter.deleteCheckpoint(lobbyId)
        afterDelete <- adapter.getCheckpoint(lobbyId)
      yield
        loaded shouldBe Some(state)
        ttl should be > 0L
        afterDelete shouldBe None

    "recover a corrupted game state from Redis checkpoint via GameEngineService" in:
      val lobbyId = freshLobbyId()
      val adapter = RedisGameStateAdapter(redisClient)
      val events = InMemoryGameEventPort()
      val service = GameEngineService(adapter, events, InMemoryTurnTimerPort())
      val checkpoint = initialGameState

      for
        _ <- adapter.saveCheckpoint(lobbyId, checkpoint)
        _ <- redisClient
          .send(Request.cmd(Command.SET).arg(ChannelsKeys.game(lobbyId)).arg("{corrupted"))
          .asScala
        ex <- recoverToExceptionIf[RecoveredGameException](service.getState(lobbyId, PlayerId(1)))
        checkpointAfter <- adapter.getCheckpoint(lobbyId)
        stateAfter <- adapter.get(lobbyId)
      yield
        ex shouldBe a[RecoveredGameException]
        checkpointAfter shouldBe None
        stateAfter shouldBe defined
        events.allEvents.headOption shouldBe Some(LifecycleEvent.StateRecovered)

    "abort a corrupted game state when no checkpoint exists in Redis" in:
      val lobbyId = freshLobbyId()
      val adapter = RedisGameStateAdapter(redisClient)
      val events = InMemoryGameEventPort()
      val service = GameEngineService(adapter, events, InMemoryTurnTimerPort())

      for
        _ <- redisClient
          .send(Request.cmd(Command.SET).arg(ChannelsKeys.game(lobbyId)).arg("{corrupted"))
          .asScala
        ex <- recoverToExceptionIf[AbortedGameException](service.getState(lobbyId, PlayerId(1)))
        stateAfter <- adapter.get(lobbyId)
        checkpointAfter <- adapter.getCheckpoint(lobbyId)
      yield
        ex shouldBe a[AbortedGameException]
        stateAfter shouldBe None
        checkpointAfter shouldBe None
        events.allEvents.headOption shouldBe defined
        events.allEvents.head shouldBe a[LifecycleEvent.GameCancelled]
