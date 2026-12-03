package io.github.pallax03.wizard.adapters.inbound.http

import io.github.pallax03.wizard.application.services.AIError
import io.github.pallax03.wizard.domain.lobby.{
  BotTone,
  BotsDifficulty,
  GameConfiguration,
  LobbyError,
  LobbyId,
  LobbyStatus,
  Player
}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.core.GameActionError

/** Unified HTTP/WebSocket transport error envelope preserving wire JSON compatibility. */
enum ApiError:
  case Lobby(err: LobbyError)
  case ActionRejected(err: GameActionError)
  case AIHint(err: AIError)
  case Internal(code: String)

/** Request payload to create or join a lobby as a human or automated bot. */
case class JoinLobbyRequest(
    name: String,
    difficulty: Option[BotsDifficulty],
    secret: Option[String] = None
)

/** Request payload to update a bot seat's conversational tone live. */
case class UpdateBotToneRequest(tone: BotTone)

/** Public player information sanitized of private authentication secrets. */
case class PublicPlayerInfo(
    id: PlayerId,
    name: String,
    difficulty: Option[BotsDifficulty] = None,
    isOnline: Boolean = false,
    strikes: Int = 0,
    botTone: Option[BotTone] = None,
    isAfkReplacement: Boolean = false
)

object PublicPlayerInfo:
  def from(player: Player): PublicPlayerInfo =
    PublicPlayerInfo(
      id = player.id,
      name = player.name,
      difficulty = player.bot.map(_.difficulty),
      isOnline = player.isOnline,
      strikes = player.strikes,
      botTone = player.bot.map(_.tone),
      isAfkReplacement = player.isAfkReplacement
    )

/** Public snapshot of lobby session composition and lifecycle status. */
case class LobbyStateResponse(
    lobbyId: LobbyId,
    status: LobbyStatus,
    players: List[PublicPlayerInfo],
    configuration: GameConfiguration,
    createdAt: Long
)

/** Registration payload returned upon joining, containing the player's private session secret. */
case class AuthLobbyPlayer(lobbyId: LobbyId, playerId: PlayerId, secret: Option[String] = None)
