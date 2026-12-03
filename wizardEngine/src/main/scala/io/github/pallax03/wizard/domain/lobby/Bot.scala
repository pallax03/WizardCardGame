package io.github.pallax03.wizard.domain.lobby

/** Defines the AI reasoning strategy assigned to automated bot players. */
enum BotsDifficulty:
  case Dumb, Hard, Impossible

/** Conversational tone assigned to a bot seat in the lobby. */
enum BotTone:
  case Silent, Friendly, Toxic

/** Bot-specific configuration pairing AI reasoning strategy with conversational tone. */
case class BotConfig(difficulty: BotsDifficulty, tone: BotTone)
