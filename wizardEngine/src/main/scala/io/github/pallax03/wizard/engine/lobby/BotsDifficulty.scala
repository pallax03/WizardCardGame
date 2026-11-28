package io.github.pallax03.wizard.engine.lobby

/** Defines the AI reasoning strategy assigned to automated bot players. */
enum BotsDifficulty:
  /** Basic Prolog strategy (v1.0.0 Giulia) via [[io.github.pallax03.wizard.engine.adapters.prolog.WizardPrologEngine]]. */
  case Dumb

  /** Contextual Prolog strategy (#222) via [[io.github.pallax03.wizard.engine.adapters.prolog.WizardPrologEngine]]. */
  case Hard

  /** CrystalBall Prolog strategy (#224) with trick-history memory and endgame search. */
  case Impossible
