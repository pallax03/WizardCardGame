package io.github.pallax03.wizard.domain.lobby

import io.github.pallax03.wizard.domain.model.core.state.PlayerGameState

/** Failure modes encountered during AI decision inference. */
enum AIError:
  /** The requested action cannot be evaluated because the game is in an unexpected phase. */
  case InvalidPhase(actualGameState: PlayerGameState)

  /** Target game session was not found in the game engine. */
  case GameNotFound

  /** The AI reasoning engine could not produce a valid move recommendation. */
  case NoHintFound
