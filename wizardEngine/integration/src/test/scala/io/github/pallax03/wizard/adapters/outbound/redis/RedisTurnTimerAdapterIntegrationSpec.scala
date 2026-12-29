package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.Promise
import scala.concurrent.duration.*

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.basic.PlayerId

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class RedisTurnTimerAdapterIntegrationSpec
    extends AsyncWordSpec
    with Matchers
    with RedisContainerSuite:

  "RedisTurnTimerAdapter (Redis Testcontainer)" should:
    "fire turn and disconnect timeout callbacks on Redis keyspace expirations" in:
      val turnLobby = freshLobbyId()
      val disconnectLobby = freshLobbyId()
      val clearedTurnLobby = freshLobbyId()
      val clearedDisconnectLobby = freshLobbyId()
      val p1 = PlayerId(1)
      val p2 = PlayerId(2)

      val pubSub = RedisPubSubAdapter(createRedisClient())
      val adapter = RedisTurnTimerAdapter(redisClient, pubSub)
      val turnExpired = Promise[(LobbyId, PlayerId)]()
      val disconnectExpired = Promise[LobbyId]()

      for
        _ <- adapter.enableExpirationEvents()
        sub <- adapter.subscribeExpirations(
          onTurnTimeout = (lid, pid) => if lid == turnLobby then turnExpired.trySuccess((lid, pid)),
          onDisconnectTimeout =
            lid => if lid == disconnectLobby then disconnectExpired.trySuccess(lid)
        )
        _ <- adapter.armTurnTimer(turnLobby, p1, ttlSeconds = 1)
        _ <- adapter.armTurnTimer(clearedTurnLobby, p2, ttlSeconds = 1)
        _ <- adapter.clearTurnTimer(clearedTurnLobby, p2)
        clearedTurnExists <- redisExists(ChannelsKeys.turnTimer(clearedTurnLobby, p2))
        _ <- adapter.armDisconnectTimer(disconnectLobby, ttlSeconds = 1)
        _ <- adapter.armDisconnectTimer(clearedDisconnectLobby, ttlSeconds = 1)
        _ <- adapter.clearDisconnectTimer(clearedDisconnectLobby)
        clearedDisconnectExists <- redisExists(ChannelsKeys.disconnectTimer(clearedDisconnectLobby))
        turnRes <- awaitPromise(turnExpired, 5.seconds)
        disconnectRes <- awaitPromise(disconnectExpired, 5.seconds)
        _ <- sub.cancel()
      yield
        clearedTurnExists shouldBe false
        clearedDisconnectExists shouldBe false
        turnRes shouldBe (turnLobby, p1)
        disconnectRes shouldBe disconnectLobby

    "deliver turn and presence notifications over Redis Pub/Sub" in:
      val lobbyId = freshLobbyId()
      val playerId = PlayerId(2)
      val pubSub = RedisPubSubAdapter(createRedisClient())
      val adapter = RedisTurnTimerAdapter(redisClient, pubSub)
      val turnReceived = Promise[(LobbyId, PlayerId)]()
      val presenceReceived = Promise[LobbyId]()

      for
        turnSub <- adapter.subscribeTurnEvents: (lid, pid) =>
          if lid == lobbyId then turnReceived.trySuccess((lid, pid))
        presenceSub <- adapter.subscribePresenceEvents: lid =>
          if lid == lobbyId then presenceReceived.trySuccess(lid)
        _ <- adapter.notifyTurn(lobbyId, playerId)
        _ <- pubSub.publishPresence(lobbyId)
        turnRes <- awaitPromise(turnReceived)
        presenceRes <- awaitPromise(presenceReceived)
        _ <- turnSub.cancel()
        _ <- presenceSub.cancel()
      yield
        turnRes shouldBe (lobbyId, playerId)
        presenceRes shouldBe lobbyId
