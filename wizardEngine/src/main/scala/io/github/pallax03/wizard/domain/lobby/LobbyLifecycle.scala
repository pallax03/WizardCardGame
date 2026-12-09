package io.github.pallax03.wizard.domain.lobby

/** Lifecycle state transitions and phase guards for [[Lobby]]. */
extension (lobby: Lobby)

  def start: Either[LobbyError, Lobby] =
    lobby.validateStartOrResume.map(_ => lobby.copy(status = LobbyStatus.IN_GAME))

  def pause: Either[LobbyError, Lobby] =
    if lobby.status == LobbyStatus.IN_GAME || lobby.status == LobbyStatus.DISCONNECTING then
      Right(lobby.copy(status = LobbyStatus.PAUSED))
    else Left(LobbyError.GameNotFound)

  def updateConfiguration(config: GameConfiguration): Either[LobbyError, Lobby] =
    config.validate.left
      .map(LobbyError.ConfigurationInvalid.apply)
      .map(_ =>
        lobby.copy(
          configuration = config,
          players = config.botTonePreset.applyToPlayers(lobby.players)
        )
      )

  def returnToLobby: Either[LobbyError, Lobby] =
    if lobby.status == LobbyStatus.FINISHED || lobby.status == LobbyStatus.PAUSED then
      Right(lobby.copy(status = LobbyStatus.WAITING))
    else if lobby.status.existGame then Left(LobbyError.GameInProgress)
    else Left(LobbyError.GameNotFound)

  def finish: Lobby = lobby.copy(status = LobbyStatus.FINISHED)

  def resetToWaiting: Lobby = lobby.copy(status = LobbyStatus.WAITING)

  def ensureInGame: Either[LobbyError, Unit] =
    Either.cond(lobby.status == LobbyStatus.IN_GAME, (), LobbyError.GamePaused)

  def ensureGameActive: Either[LobbyError, Unit] =
    Either.cond(lobby.status != LobbyStatus.WAITING, (), LobbyError.GameNotFound)
