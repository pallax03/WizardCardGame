package io.github.pallax03.wizard.domain.lobby

import io.github.pallax03.wizard.domain.model.basic.PlayerId

/** Domain errors returned by lobby lifecycle and player management operations. */
enum LobbyError:
  case Full, GameInProgress, GamePaused, NotEnoughPlayers, PlayersOffline,
    LobbyNotFound, GameNotFound, NotAuthenticated, ConcurrentModification
  case PlayerNotFound(playerId: PlayerId)
  case NotABot(playerId: PlayerId)
  case ConfigurationInvalid(err: ConfigurationErrors)
