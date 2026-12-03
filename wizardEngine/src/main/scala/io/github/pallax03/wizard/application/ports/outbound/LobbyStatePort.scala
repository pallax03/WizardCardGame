package io.github.pallax03.wizard.application.ports.outbound

import scala.concurrent.Future

import io.github.pallax03.wizard.domain.lobby.*

/**
 * Distributed persistence port managing lobby room states across the cluster.
 *
 * Serves as the single source of truth in the distributed key-value store (e.g., Redis)
 * for lobby state retrieval, atomic Compare-And-Swap mutations, and eviction.
 */
trait LobbyStatePort:

  /** Retrieves the current state of the lobby from the distributed store. */
  def getLobby(lobbyId: LobbyId): Future[Either[LobbyError, Lobby]]

  /** Retrieves the lobby state and verifies the player's private session secret. */
  def getAuthLobby(lobbyId: LobbyId, secret: String): Future[Either[LobbyError, (Player, Lobby)]]

  /**
   * Atomically creates or mutates lobby state using optimistic concurrency control.
   *
   * @param lobbyId target lobby identifier.
   * @param f transformation function receiving `None` if absent or `Some(lobby)` if present,
   *          returning `(result, newLobby, optionalSystemEvent)`.
   */
  def upsertLobby[A](lobbyId: LobbyId)(
      f: Option[Lobby] => Either[LobbyError, (A, Lobby, Option[SystemEvent])]
  ): Future[Either[LobbyError, A]]

  /**
   * Atomically mutates an existing lobby state using optimistic concurrency control.
   *
   * Fails with [[LobbyError.LobbyNotFound]] if the lobby does not exist.
   */
  def updateLobby[A](lobbyId: LobbyId)(
      f: Lobby => Either[LobbyError, (A, Lobby, Option[SystemEvent])]
  ): Future[Either[LobbyError, A]] =
    upsertLobby(lobbyId):
      case Some(lobby) => f(lobby)
      case None        => Left(LobbyError.LobbyNotFound)

  /** Authenticates the player via session secret prior to executing an atomic lobby mutation. */
  def updateAuthLobby[A](lobbyId: LobbyId, secret: String)(
      f: (Player, Lobby) => Either[LobbyError, (A, Lobby, Option[SystemEvent])]
  ): Future[Either[LobbyError, A]] =
    updateLobby(lobbyId): lobby =>
      lobby.authenticate(secret).flatMap(player => f(player, lobby))

  /** Evicts the specified lobby room from the distributed store. */
  def deleteLobby(lobbyId: LobbyId): Future[Either[LobbyError, Unit]]

  /** Publishes a [[SystemEvent]] to all subscribers of the specified lobby. */
  def publishSystemEvent(lobbyId: LobbyId, event: SystemEvent): Future[Unit]
