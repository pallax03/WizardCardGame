package io.github.pallax03.wizard.application.ports.outbound

import scala.concurrent.Future

import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.core.state.ServerGameState

/** Outbound persistence port for active game states and round recovery checkpoints. */
trait GameStateRepository:
  def get(lobbyId: LobbyId): Future[Option[ServerGameState]]
  def save(lobbyId: LobbyId, state: ServerGameState): Future[Unit]
  def delete(lobbyId: LobbyId): Future[Unit]

  def updateWithCas[A](
      lobbyId: LobbyId,
      onMissing: => Future[A],
      onExhausted: => Future[A]
  )(
      transform: ServerGameState => Future[Either[A, (ServerGameState, A, () => Future[Unit])]]
  ): Future[A]

  def getCheckpoint(lobbyId: LobbyId): Future[Option[ServerGameState]]
  def saveCheckpoint(lobbyId: LobbyId, state: ServerGameState): Future[Unit]
  def deleteCheckpoint(lobbyId: LobbyId): Future[Unit]
