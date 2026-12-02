package io.github.pallax03.wizard.application.timer

import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.Future

import cats.syntax.all.*

import io.vertx.core.AbstractVerticle
import io.vertx.redis.client.{Command, Redis, Request}

import io.github.pallax03.wizard.codecs.engine.lobby.LobbyPlayerCodecs.given
import io.github.pallax03.wizard.codecs.engine.lobby.SystemEventCodecs.given
import io.github.pallax03.wizard.codecs.syntax.CodecSyntax.*
import io.github.pallax03.wizard.engine.lobby.{
  Lobby,
  LobbyId,
  LobbyPlayer,
  LobbyStatus,
  SystemEvent
}
import io.github.pallax03.wizard.engine.model.basic.PlayerId
import io.github.pallax03.wizard.engine.ports.{InboundPort, LobbyStatePort, PubSubPort}
import io.github.pallax03.wizard.util.FutureSyntax.*
import io.github.pallax03.wizard.util.{ChannelsKeys, LogContext, RedisUtil, WizardLogger}

/**
 * Vert.x worker verticle managing player turn deadlines and AFK disconnections.
 *
 * Utilizes Redis Keyspace Notifications (`notify-keyspace-events Ex`) to trigger action
 * timeouts without in-memory stateful timers:
 *  - Turn Arming (`handleTurnEvent`): Sets `timer:<lobbyId>:<playerId>` with player-specific TTL
 *    computed by [[io.github.pallax03.wizard.engine.lobby.GameConfiguration.calculateTTL]]
 *    (dedicated short timeout for bot turns, decaying TTL for humans).
 *  - Turn Expiration (`handleExpiredKey`):
 *     - Increments player AFK strikes.
 *     - If strikes reach [[io.github.pallax03.wizard.engine.lobby.GameConfiguration.maxStrikes]],
 *       marks the player offline and emits [[SystemEvent.offline]].
 *     - Otherwise, invokes [[InboundPort.forceFallbackAction]] to make a legal fallback move.
 *  - Disconnect Grace Expiration: Replaces lingering offline players with automated bots
 *    via [[io.github.pallax03.wizard.engine.lobby.Lobby.replaceOfflinePlayersWithBots]] and resumes play.
 */
class TurnTimerVerticle(
    pubSubPort: PubSubPort,
    redisClient: Redis,
    inboundPort: InboundPort,
    lobbyStatePort: LobbyStatePort
) extends AbstractVerticle:

  override def start(): Unit =
    redisClient
      .send(
        Request.cmd(Command.create("CONFIG")).arg("SET").arg("notify-keyspace-events").arg("Ex")
      )
      .onComplete(_ => ())

    pubSubPort
      .subscribe(ChannelsKeys.TURN_TIMER_KEYSPACE, handleExpiredKey)
      .fireAndForget("timer keyspace subscribe")
    pubSubPort
      .subscribe(
        ChannelsKeys.TURN_EVENTS_CHANNEL,
        msg => handleTurnEvent(msg).fireAndForget("turn event")
      )
      .fireAndForget("turn events subscribe")
    pubSubPort
      .subscribe(
        ChannelsKeys.LOBBY_PRESENCE_CHANNEL,
        msg => handlePresenceEvent(LobbyId(msg)).fireAndForget("lobby presence")
      )
      .fireAndForget("lobby presence subscribe")

  private[timer] def handleTurnEvent(jsonStr: String): Future[Unit] =
    (for
      payload <- Future.fromTry(jsonStr.decodeAs[LobbyPlayer].toTry)
      lobbyResult <- lobbyStatePort.getLobby(payload.lobbyId)
      _ <- lobbyResult match
        case Right(lobby) if lobby.status == LobbyStatus.IN_GAME =>
          lobby.players.find(_.id == payload.playerId) match
            case Some(player) =>
              redisClient
                .send(
                  RedisUtil.setWithDefaultTTL(
                    ChannelsKeys.turnTimer(payload.lobbyId, payload.playerId),
                    "1",
                    lobby.configuration.calculateTTL(player).toString
                  )
                )
                .asScala
                .void
            case None => Future.unit
        case _ => Future.unit
    yield ()).recover(_ => ())

  private def handleExpiredKey(expiredKey: String): Unit =
    expiredKey.split(':') match
      case Array("timer", lobbyIdStr, playerIdStr) =>
        handleTurnTimeout(LobbyId(lobbyIdStr), PlayerId(playerIdStr.toInt))
          .fireAndForget("turn timeout")
      case Array("disconnect", lobbyIdStr) =>
        handleDisconnectTimeout(LobbyId(lobbyIdStr))
      case _ => ()

  private[timer] def handlePresenceEvent(lobbyId: LobbyId): Future[Unit] =
    lobbyStatePort
      .getLobby(lobbyId)
      .flatMap:
        case Right(lobby) => syncDisconnectTimer(lobbyId, lobby)
        case Left(_)      => Future.unit
      .recover(_ => ())

  private def syncDisconnectTimer(
      lobbyId: LobbyId,
      lobby: Lobby
  ): Future[Unit] =
    if !lobby.status.existGame then Future.unit
    else if lobby.status == LobbyStatus.DISCONNECTING then
      redisClient
        .send(
          RedisUtil.setWithDefaultTTL(
            ChannelsKeys.disconnectTimer(lobbyId),
            "1",
            lobby.configuration.timer.toString
          )
        )
        .asScala
        .void
    else
      redisClient
        .send(Request.cmd(Command.DEL).arg(ChannelsKeys.disconnectTimer(lobbyId)))
        .asScala
        .void

  private def handleHumanStrike(
      lobbyId: LobbyId,
      playerId: PlayerId,
      maxStrikes: Int
  ): Future[Unit] =
    lobbyStatePort
      .updateLobby[Int](lobbyId)(l =>
        l.updateStrikes(playerId, 1)
          .map((s, nl) => (s, nl, Some(SystemEvent.strikesUpdated(playerId, s))))
      )
      .flatMap:
        case Right(strikes) if strikes >= maxStrikes =>
          lobbyStatePort
            .updateLobby[Lobby](lobbyId)(l =>
              l.handleOnlineStatusChange(playerId, false)
                .map(nl => (nl, nl, Some(SystemEvent.offline(playerId))))
            )
            .flatMap:
              case Right(newLobby) => syncDisconnectTimer(lobbyId, newLobby)
              case Left(_)         => Future.unit
        case Right(_) => inboundPort.forceFallbackAction(lobbyId, playerId)
        case Left(_)  => Future.unit

  private[timer] def handleTurnTimeout(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    lobbyStatePort
      .getLobby(lobbyId)
      .flatMap:
        case Right(lobby) if lobby.status == LobbyStatus.IN_GAME =>
          lobby.players.find(_.id == playerId) match
            case Some(player) if player.isBot =>
              inboundPort.forceFallbackAction(lobbyId, playerId)
            case Some(_) =>
              handleHumanStrike(lobbyId, playerId, lobby.configuration.maxStrikes)
            case None => Future.unit
        case _ => Future.unit
      .recover: ex =>
        given LogContext = LogContext(lobbyId, playerId)
        WizardLogger.error(s"Timer action failed: ${ex.getMessage}")

  private def handleDisconnectTimeout(lobbyId: LobbyId): Unit =
    lobbyStatePort
      .updateLobby[(List[PlayerId], LobbyStatus)](lobbyId): lobby =>
        if lobby.status == LobbyStatus.DISCONNECTING then
          val (offlineIds, newLobby) = lobby.replaceOfflinePlayersWithBots()
          Right(((offlineIds, newLobby.status), newLobby, None))
        else Right(((Nil, lobby.status), lobby, None))
      .flatMap:
        case Right((offlineIds, newStatus)) if offlineIds.nonEmpty =>
          for
            _ <- offlineIds.traverse_(pid =>
              pubSubPort.publish(
                ChannelsKeys.pubSubLobbyChannel(lobbyId),
                SystemEvent.afkReplaced(pid).toJson
              )
            )
            _ <-
              if newStatus == LobbyStatus.IN_GAME then inboundPort.resumeGame(lobbyId)
              else Future.unit
          yield ()
        case _ => Future.unit
      .recover: ex =>
        given LogContext = LogContext(lobbyId)
        WizardLogger.error(s"Disconnect timer failed: ${ex.getMessage}")
      .fireAndForget("disconnect timeout")
