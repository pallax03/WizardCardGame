package io.github.pallax03.wizard.application.ports.inbound

import scala.concurrent.Future

import io.github.pallax03.wizard.domain.lobby.{GameConfiguration, LobbyId}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.core.state.PlayerGameState
import io.github.pallax03.wizard.domain.model.core.{GameAction, GameActionError}

/** Read-only query port for retrieving player-scoped game state (Fog of War). */
trait GameQueryPort:
  def getState(lobbyId: LobbyId, playerId: PlayerId): Future[Option[PlayerGameState]]

/** Lifecycle port for starting, resuming, and deleting game sessions. */
trait GameLifecyclePort:
  def startGame(lobbyId: LobbyId, players: List[PlayerId], config: GameConfiguration): Future[Unit]
  def resumeGame(lobbyId: LobbyId): Future[Unit]
  def deleteGame(lobbyId: LobbyId): Future[Unit]

/** Command port for submitting player actions and AFK fallback moves. */
trait GameCommandPort:
  def submitAction(lobbyId: LobbyId, action: GameAction): Future[Either[GameActionError, Unit]]
  def forceFallbackAction(lobbyId: LobbyId, playerId: PlayerId): Future[Unit]

/** Composite driving port for the Wizard game engine. */
trait GameEnginePort extends GameQueryPort with GameLifecyclePort with GameCommandPort
