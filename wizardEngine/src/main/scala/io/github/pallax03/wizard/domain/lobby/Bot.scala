package io.github.pallax03.wizard.domain.lobby

import io.github.pallax03.wizard.domain.model.events.WizardEvent

/** Defines the AI reasoning strategy assigned to automated bot players. */
/** Based on [[io.github.pallax03.wizard.application.services.bot.strategy.PrologBotStrategy]]. */
enum BotsDifficulty:
  case Dumb, Hard, Impossible

/** Conversational tone assigned to a bot seat in the lobby. */
enum BotTone:
  case Silent, Friendly, Toxic

/** Bot-specific configuration pairing AI reasoning strategy with conversational tone. */
case class BotConfig(difficulty: BotsDifficulty, tone: BotTone)

/**
 * Payload published to the Redis Stream `bot:tasks` for each bot turn.
 *
 * @param lobbyId    the lobby where the bot is playing.
 * @param invitation the typed [[WizardEvent]] (always an [[io.github.pallax03.wizard.domain.model.events.InvitationEvent]]).
 */
case class BotTask(lobbyId: LobbyId, invitation: WizardEvent)
