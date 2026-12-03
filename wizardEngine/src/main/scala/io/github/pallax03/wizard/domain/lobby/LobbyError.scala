package io.github.pallax03.wizard.domain.lobby
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.core.GameActionError

/** Domain errors returned by lobby lifecycle and player management operations. */
enum LobbyError:
  case Full, GameInProgress, GamePaused, NotEnoughPlayers, PlayersOffline,
    LobbyNotFound, GameNotFound, NotAuthenticated
  case PlayerNotFound(playerId: PlayerId)
  case NotABot(playerId: PlayerId)
  case GameActionRejected(err: GameActionError)
  case IAHintError(code: String)
  case ConfigurationInvalid(err: ConfigurationErrors)
  case InternalServerError(code: String)
