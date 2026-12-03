package io.github.pallax03.wizard.adapters

import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.basic.PlayerId

/** Central registry of Redis key namespaces, stream names, and Pub/Sub channel schemas. */
object ChannelsKeys:
  /** Redis Stream where the engine publishes bot tasks (one entry per InvitationEvent). */
  val BOT_TASKS_STREAM: String = "bot:tasks"

  /** Consumer group name used by competing bot worker instances. */
  val BOT_CONSUMER_GROUP: String = "bot_workers"

  /** Key storing serialized lobby state: `lobby:<lobbyId>`. */
  def lobby(id: LobbyId): String = s"lobby:${id.toString}"

  /** Key storing active game state: `game:<lobbyId>`. */
  def game(id: LobbyId): String = s"game:${id.toString}"

  /** Key storing stable round recovery checkpoint: `game:<lobbyId>:checkpoint`. */
  def gameCheckpoint(id: LobbyId): String = s"${game(id)}:checkpoint"

  /** Pub/Sub channel broadcasting events to all clients in a lobby: `channel:<lobbyId>`. */
  def pubSubLobbyChannel(id: LobbyId): String = s"channel:${id.toString}"

  /** Pub/Sub channel routing private unicast events to a specific player: `channel:<lobbyId>:<playerId>`. */
  def pubSubLobbyPlayerChannel(id: LobbyId, playerId: PlayerId): String =
    s"channel:${id.toString}:${playerId.toInt}"

  /** Expiring key tracking turn deadlines: `timer:<lobbyId>:<playerId>`. */
  def turnTimer(lobbyId: LobbyId, playerId: PlayerId): String =
    s"timer:${lobbyId.toString}:${playerId.toInt}"

  /** Expiring key tracking disconnected lobby retention: `disconnect:<lobbyId>`. */
  def disconnectTimer(lobbyId: LobbyId): String =
    s"disconnect:${lobbyId.toString}"

  /** Redis keyspace notification topic monitored for expired turn timer keys. */
  val TURN_TIMER_KEYSPACE: String = "__keyevent@0__:expired"

  /** Internal Pub/Sub channel broadcasting turn initiation events to timer verticles. */
  val TURN_EVENTS_CHANNEL: String = "system:turn_events"

  /** Internal Pub/Sub channel notifying timer verticles of player presence changes. */
  val LOBBY_PRESENCE_CHANNEL: String = "system:lobby_presence"
