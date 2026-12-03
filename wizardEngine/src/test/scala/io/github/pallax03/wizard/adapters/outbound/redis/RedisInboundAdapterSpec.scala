package io.github.pallax03.wizard.adapters.outbound.redis

import scala.collection.mutable
import scala.concurrent.Future

import io.vertx.core.Future as VertxFuture
import io.vertx.core.buffer.Buffer
import io.vertx.redis.client.impl.types.{BulkType, NumberType}
import io.vertx.redis.client.{Command, Response}

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.application.ports.outbound.{GameEventPort, GameRecoveryPort}
import io.github.pallax03.wizard.domain.lobby.{LobbyId, defaultLobbyId}
import io.github.pallax03.wizard.domain.model.basic.*
import io.github.pallax03.wizard.domain.model.basic.bidding.Bids
import io.github.pallax03.wizard.domain.model.basic.gameplay.Round
import io.github.pallax03.wizard.domain.model.core.state.{
  GameState,
  PlayerGameState,
  ServerCoreState,
  ServerGameState
}
import io.github.pallax03.wizard.domain.model.core.{
  AbortedGameException,
  GameAction,
  GameActionError,
  GameException,
  RecoveredGameException
}
import io.github.pallax03.wizard.domain.model.events.WizardEvent
import io.github.pallax03.wizard.presentation.domain.model.core.state.GameStateCodecs.given
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class RedisInboundAdapterSpec extends AsyncWordSpec with Matchers:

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

  private class RecordingOutboundPort extends GameEventPort:
    val events: mutable.ListBuffer[(LobbyId, List[WizardEvent])] = mutable.ListBuffer.empty

    override def publish(lobbyId: LobbyId, evs: WizardEvent*): Future[Unit] =
      events.addOne((lobbyId, evs.toList))
      Future.unit

  private class RecordingRecoveryPort(result: Boolean = true) extends GameRecoveryPort:
    val calls: mutable.ListBuffer[(LobbyId, GameException)] = mutable.ListBuffer.empty

    override def attemptRecovery(lobbyId: LobbyId, exception: GameException): Future[Boolean] =
      calls.addOne((lobbyId, exception))
      Future.successful(result)

  private def bulk(s: String): Response = BulkType.create(Buffer.buffer(s), false)
  private def num(n: Long): Response = NumberType.create(n)

  "RedisInboundAdapter" when:
    "handling forceFallbackAction" should:
      "apply a legal fallback move via CAS, clear the turn timer, and publish events" in:
        var storedJson = p1BiddingState.toJson
        val redis = new StubRedis((cmd, args) =>
          cmd match
            case Command.GET => VertxFuture.succeededFuture(bulk(storedJson))
            case Command.EVAL if args.lift(2).contains(ChannelsKeys.game(defaultLobbyId)) =>
              val expected = args(3)
              val nextJson = args(4)
              if storedJson == expected then
                storedJson = nextJson
                VertxFuture.succeededFuture(num(1L))
              else VertxFuture.succeededFuture(num(0L))
            case Command.DEL => VertxFuture.succeededFuture(num(1L))
            case _           => VertxFuture.succeededFuture(null)
        )
        val outbound = new RecordingOutboundPort
        val recovery = new RecordingRecoveryPort()
        val adapter = RedisInboundAdapter(redis, outbound, recovery)

        adapter
          .forceFallbackAction(defaultLobbyId, p1)
          .map: _ =>
            recovery.calls shouldBe empty
            outbound.events should have size 1
            redis.commands.exists(_._1 == Command.EVAL) shouldBe true
            redis.commands.exists { case (c, args) =>
              c == Command.DEL && args.contains(ChannelsKeys.turnTimer(defaultLobbyId, p1))
            } shouldBe true
            storedJson.decodeAs[ServerGameState].toOption should not be Some(p1BiddingState)

      "trigger GameRecoveryPort when fallback produces an illegal move" in:
        val redis = new StubRedis((cmd, _) =>
          cmd match
            case Command.GET => VertxFuture.succeededFuture(bulk(p1BiddingState.toJson))
            case _           => VertxFuture.succeededFuture(null)
        )
        val outbound = new RecordingOutboundPort
        val recoveryTrue = new RecordingRecoveryPort(result = true)
        val illegalFallback: (PlayerGameState, PlayerId) => Option[GameAction] =
          (_, pid) => Some(GameAction.PlaceBid(pid, 99))
        val adapter = RedisInboundAdapter(redis, outbound, recoveryTrue, illegalFallback)

        recoverToSucceededIf[RecoveredGameException](
          adapter.forceFallbackAction(defaultLobbyId, p1)
        ).map: _ =>
          recoveryTrue.calls should have size 1
          recoveryTrue.calls.head._2 shouldBe a[GameException.CorruptedState]
          outbound.events shouldBe empty

      "trigger GameRecoveryPort with AbortedGameException when Redis state is corrupted JSON" in:
        val redis = new StubRedis((cmd, _) =>
          cmd match
            case Command.GET => VertxFuture.succeededFuture(bulk("{not-valid-json"))
            case _           => VertxFuture.succeededFuture(null)
        )
        val outbound = new RecordingOutboundPort
        val recoveryFalse = new RecordingRecoveryPort(result = false)
        val adapter = RedisInboundAdapter(redis, outbound, recoveryFalse)

        recoverToSucceededIf[AbortedGameException](
          adapter.forceFallbackAction(defaultLobbyId, p1)
        ).map: _ =>
          recoveryFalse.calls should have size 1
          recoveryFalse.calls.head._2 shouldBe a[GameException.CorruptedState]

      "ignore benign NotYourTurn and InvalidAction races without triggering recovery" in:
        val redis = new StubRedis((cmd, _) =>
          cmd match
            case Command.GET => VertxFuture.succeededFuture(bulk(p1BiddingState.toJson))
            case _           => VertxFuture.succeededFuture(null)
        )
        val outbound = new RecordingOutboundPort
        val recovery = new RecordingRecoveryPort()

        val wrongTurnFallback: (PlayerGameState, PlayerId) => Option[GameAction] =
          (_, _) => Some(GameAction.PlaceBid(p2, 0))
        val adapter1 = RedisInboundAdapter(redis, outbound, recovery, wrongTurnFallback)
        val wrongPhaseFallback: (PlayerGameState, PlayerId) => Option[GameAction] =
          (_, pid) => Some(GameAction.ResolveTrumpColor(pid, cards.Card.Color.Red))
        val adapter2 = RedisInboundAdapter(redis, outbound, recovery, wrongPhaseFallback)

        for
          _ <- adapter1.forceFallbackAction(defaultLobbyId, p1)
          _ <- adapter2.forceFallbackAction(defaultLobbyId, p1)
        yield
          recovery.calls shouldBe empty
          outbound.events shouldBe empty

      "retry cleanly when a concurrent human move wins the CAS race" in:
        var getCount = 0
        val redis = new StubRedis((cmd, _) =>
          cmd match
            case Command.GET =>
              getCount += 1
              val payload = if getCount == 1 then p1BiddingState.toJson else p2BiddingState.toJson
              VertxFuture.succeededFuture(bulk(payload))
            case Command.EVAL => VertxFuture.succeededFuture(num(0L))
            case _            => VertxFuture.succeededFuture(null)
        )
        val outbound = new RecordingOutboundPort
        val recovery = new RecordingRecoveryPort()
        val adapter = RedisInboundAdapter(redis, outbound, recovery)

        adapter
          .forceFallbackAction(defaultLobbyId, p1)
          .map: _ =>
            getCount shouldBe 2
            recovery.calls shouldBe empty
            outbound.events shouldBe empty
            redis.commands.exists(_._1 == Command.DEL) shouldBe false

    "handling submitAction and absent game state" should:
      "retry on CAS conflict and reject the stale move with NotYourTurn instead of overwriting" in:
        var getCount = 0
        val redis = new StubRedis((cmd, _) =>
          cmd match
            case Command.GET =>
              getCount += 1
              val payload = if getCount == 1 then p1BiddingState.toJson else p2BiddingState.toJson
              VertxFuture.succeededFuture(bulk(payload))
            case Command.EVAL => VertxFuture.succeededFuture(num(0L))
            case _            => VertxFuture.succeededFuture(null)
        )
        val outbound = new RecordingOutboundPort
        val recovery = new RecordingRecoveryPort()
        val adapter = RedisInboundAdapter(redis, outbound, recovery)

        adapter
          .submitAction(defaultLobbyId, GameAction.PlaceBid(p1, 0))
          .map: res =>
            res shouldBe Left(GameActionError.NotYourTurn(p2))
            getCount shouldBe 2
            recovery.calls shouldBe empty
            outbound.events shouldBe empty

      "succeed cleanly when game key is absent in Redis" in:
        val redis = new StubRedis((_, _) => VertxFuture.succeededFuture(null))
        val outbound = new RecordingOutboundPort
        val recovery = new RecordingRecoveryPort()
        val adapter = RedisInboundAdapter(redis, outbound, recovery)

        for
          submitRes <- adapter.submitAction(defaultLobbyId, GameAction.PlaceBid(p1, 0))
          _ <- adapter.forceFallbackAction(defaultLobbyId, p1)
        yield
          submitRes shouldBe Right(())
          recovery.calls shouldBe empty
          outbound.events shouldBe empty
