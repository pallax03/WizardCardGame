package io.github.pallax03.wizard.engine.adapters.redis

import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.Future

import cats.syntax.all.*

import io.vertx.redis.client.{Command, Redis, Request}

import io.github.pallax03.wizard.codecs.engine.model.core.state.GameStateCodecs.given
import io.github.pallax03.wizard.codecs.syntax.CodecSyntax.*
import io.github.pallax03.wizard.engine.lobby.*
import io.github.pallax03.wizard.engine.model.basic.*
import io.github.pallax03.wizard.engine.model.core.*
import io.github.pallax03.wizard.engine.model.core.state.*
import io.github.pallax03.wizard.engine.model.events.*
import io.github.pallax03.wizard.engine.model.rules.FallbackStrategy
import io.github.pallax03.wizard.engine.ports.{GameRecoveryPort, InboundPort, OutboundPort}
import io.github.pallax03.wizard.util.FutureSyntax.*
import io.github.pallax03.wizard.util.{ChannelsKeys, RedisUtil}

/**
 * Redis adapter for [[io.github.pallax03.wizard.engine.ports.InboundPort]].
 *
 * Persists active game sessions in Redis Key-Value with optimistic CAS writes ([[RedisCasScripts.casGameScript]]),
 * round checkpointing for [[GameRecoveryPort]] rollback, turn timer eviction, and AFK/recovery fallback execution.
 */
class RedisInboundAdapter(
    private val redisClient: Redis,
    private val outboundPort: OutboundPort,
    private val recoveryPort: GameRecoveryPort,
    private val fallbackMove: (PlayerGameState, PlayerId) => Option[GameAction] = (state, pid) =>
      FallbackStrategy.fallbackMove(state, pid)
) extends InboundPort:

  private def decodeGameState(rawGameState: String): ServerGameState =
    rawGameState.decodeAs[ServerGameState] match
      case Right(state) => state
      case Left(err)    => throw GameException.CorruptedState(s"redis: ${err.toString}")

  private def fetchRawGameState(lobbyId: LobbyId): Future[Option[(String, ServerGameState)]] =
    redisClient
      .send(Request.cmd(Command.GET).arg(ChannelsKeys.game(lobbyId)))
      .asScala
      .map(Option(_).map { r =>
        val raw = r.toString
        (raw, decodeGameState(raw))
      })

  private def withRecovery[T](lobbyId: LobbyId)(action: => Future[T]): Future[T] =
    action.recoverWith:
      case ge: GameException =>
        recoveryPort
          .attemptRecovery(lobbyId, ge)
          .flatMap: recovered =>
            Future.failed(
              if recovered then RecoveredGameException(ge) else AbortedGameException(ge)
            )

  private def commitSideEffects(
      lobbyId: LobbyId,
      playerId: PlayerId,
      newState: GameEngine
  ): Future[Unit] =
    val checkpointKey = ChannelsKeys.gameCheckpoint(lobbyId)
    val checkpointOp = newState.state match
      case _: GameState.Ended => List(Request.cmd(Command.DEL).arg(checkpointKey))
      case _ if newState.events.exists(_.isInstanceOf[ProgressEvent.RoundScored]) =>
        List(RedisUtil.setWithDefaultTTL(checkpointKey, newState.state.toJson))
      case _ => List.empty
    val clearTimer = Request.cmd(Command.DEL).arg(ChannelsKeys.turnTimer(lobbyId, playerId))
    (clearTimer +: checkpointOp)
      .traverse_(r => redisClient.send(r).asScala)
      .flatMap(_ => outboundPort.publish(lobbyId, newState.events*))

  private def applyWithCas[A](
      lobbyId: LobbyId,
      onMissing: => Future[A],
      onExhausted: => Future[A],
      attemptsLeft: Int = RedisCasScripts.MaxRetries
  )(
      compute: ServerGameState => Future[Either[A, (GameEngine, PlayerId, A)]]
  ): Future[A] =
    fetchRawGameState(lobbyId).flatMap:
      case None => onMissing
      case Some((raw, state)) =>
        compute(state).flatMap:
          case Left(shortCircuit) => Future.successful(shortCircuit)
          case Right((newState, pid, result)) =>
            RedisCasScripts
              .tryCas(
                redisClient,
                RedisCasScripts.casGameScript,
                ChannelsKeys.game(lobbyId),
                raw,
                newState.state.toJson
              )
              .flatMap:
                case true => commitSideEffects(lobbyId, pid, newState).as(result)
                case false if attemptsLeft > 1 =>
                  applyWithCas(lobbyId, onMissing, onExhausted, attemptsLeft - 1)(compute)
                case false => onExhausted

  /** @inheritdoc */
  override def getState(lobbyId: LobbyId, playerId: PlayerId): Future[Option[PlayerGameState]] =
    withRecovery(lobbyId):
      fetchRawGameState(lobbyId).map(_.map((_, state) => PlayerGameState.from(state, playerId)))

  /** @inheritdoc */
  override def startGame(
      lobbyId: LobbyId,
      players: List[PlayerId],
      config: GameConfiguration
  ): Future[Unit] =
    val initialState = GameEngine.initializeGame(players)
    redisClient
      .send(
        RedisUtil.setWithDefaultTTL(ChannelsKeys.game(lobbyId), initialState.state.toJson)
      )
      .asScala
      .map(_ => outboundPort.publish(lobbyId, initialState.events*))

  /** @inheritdoc */
  override def resumeGame(lobbyId: LobbyId): Future[Unit] =
    withRecovery(lobbyId):
      fetchRawGameState(lobbyId).flatMap:
        case Some((_, state)) =>
          val invitations =
            state.playersIds.flatMap(id => PlayerGameState.from(state, id).pendingInvitation(id))
          outboundPort.publish(
            lobbyId,
            LifecycleEvent.GameResumed(state.playersIds) +: invitations*
          )
          Future.unit
        case None =>
          Future.failed(GameException.CorruptedState("Game state missing on resume"))

  /** @inheritdoc */
  override def deleteGame(lobbyId: LobbyId): Future[Unit] =
    List(ChannelsKeys.game(lobbyId), ChannelsKeys.gameCheckpoint(lobbyId))
      .traverse_(k => redisClient.send(Request.cmd(Command.DEL).arg(k)).asScala)
      .flatMap(_ => outboundPort.publish(lobbyId, LifecycleEvent.GameCancelled(None)))

  /** @inheritdoc */
  override def submitAction(
      lobbyId: LobbyId,
      action: GameAction
  ): Future[Either[GameActionError, Unit]] =
    withRecovery(lobbyId):
      applyWithCas(
        lobbyId,
        onMissing = Future.successful(Right(())),
        onExhausted = Future.failed(GameException.CorruptedState("CAS conflict limit exceeded"))
      ): state =>
        Future.successful:
          GameEngine.processAction(state, action) match
            case Left(err)       => Left(Left(err))
            case Right(newState) => Right((newState, action.playerId, Right(())))

  /** @inheritdoc */
  override def forceFallbackAction(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    withRecovery(lobbyId):
      applyWithCas(lobbyId, onMissing = Future.unit, onExhausted = Future.unit): state =>
        fallbackMove(PlayerGameState.from(state, playerId), playerId) match
          case None => Future.successful(Left(()))
          case Some(action) =>
            GameEngine.processAction(state, action) match
              case Left(_: GameActionError.NotYourTurn | _: GameActionError.InvalidAction) =>
                Future.successful(Left(()))
              case Left(err) =>
                Future.failed(GameException.CorruptedState(s"Fallback failed: $err"))
              case Right(newState) =>
                Future.successful(Right((newState, action.playerId, ())))
