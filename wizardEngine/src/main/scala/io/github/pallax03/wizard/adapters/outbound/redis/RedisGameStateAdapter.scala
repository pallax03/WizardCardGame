package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.{ExecutionContext, Future}

import io.vertx.redis.client.Redis

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.application.ports.outbound.GameStateRepository
import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.core.GameException
import io.github.pallax03.wizard.domain.model.core.state.ServerGameState
import io.github.pallax03.wizard.presentation.domain.model.core.state.GameStateCodecs.given
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*

/** Thin Redis persistence adapter implementing [[GameStateRepository]]. */
class RedisGameStateAdapter(redisClient: Redis)(using ExecutionContext) extends GameStateRepository:

  private def decode(raw: String): ServerGameState =
    raw.decodeAs[ServerGameState] match
      case Right(state) => state
      case Left(err)    => throw GameException.CorruptedState(s"redis: ${err.toString}")

  override def get(lobbyId: LobbyId): Future[Option[ServerGameState]] =
    RedisSupport.get(redisClient, ChannelsKeys.game(lobbyId)).map(_.map(decode))

  override def save(lobbyId: LobbyId, state: ServerGameState): Future[Unit] =
    RedisSupport.setWithTTL(redisClient, ChannelsKeys.game(lobbyId), state.toJson)

  override def delete(lobbyId: LobbyId): Future[Unit] =
    RedisSupport.del(redisClient, ChannelsKeys.game(lobbyId))

  override def updateWithCas[A](
      lobbyId: LobbyId,
      onMissing: => Future[A],
      onExhausted: => Future[A]
  )(
      transform: ServerGameState => Future[Either[A, (ServerGameState, A, () => Future[Unit])]]
  ): Future[A] =
    RedisSupport.casLoop(redisClient, ChannelsKeys.game(lobbyId), onExhausted):
      case None => onMissing.map(Left(_))
      case Some(raw) =>
        transform(decode(raw)).map(_.map((next, res, onCommit) => (next.toJson, res, onCommit)))

  override def getCheckpoint(lobbyId: LobbyId): Future[Option[ServerGameState]] =
    RedisSupport.get(redisClient, ChannelsKeys.gameCheckpoint(lobbyId)).map(_.map(decode))

  override def saveCheckpoint(lobbyId: LobbyId, state: ServerGameState): Future[Unit] =
    RedisSupport.setWithTTL(redisClient, ChannelsKeys.gameCheckpoint(lobbyId), state.toJson)

  override def deleteCheckpoint(lobbyId: LobbyId): Future[Unit] =
    RedisSupport.del(redisClient, ChannelsKeys.gameCheckpoint(lobbyId))
