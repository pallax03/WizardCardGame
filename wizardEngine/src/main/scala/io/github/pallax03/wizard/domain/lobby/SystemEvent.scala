package io.github.pallax03.wizard.domain.lobby

import io.github.pallax03.wizard.domain.model.basic.PlayerId

/** Structured payload for `bot_tone_changed` [[SystemEvent]] notifications. */
case class BotToneChangedFields(oldTone: BotTone, newTone: BotTone, changedBy: PlayerId)

/**
 * Represents infrastructure, connection presence, or administrative events concerning a lobby participant.
 *
 * @param playerId the player associated with this system notification.
 * @param action   the action or status tag (e.g. `"online"`, `"offline"`, `"afk_replaced"`, `"bot_tone_changed"`).
 * @param fields   optional strongly-typed metadata for events carrying structured details.
 */
case class SystemEvent(
    playerId: PlayerId,
    action: String,
    fields: Option[BotToneChangedFields] = None
)

object SystemEvent:
  def online(playerId: PlayerId): SystemEvent = SystemEvent(playerId, "online")
  def offline(playerId: PlayerId): SystemEvent = SystemEvent(playerId, "offline")
  def joined(playerId: PlayerId): SystemEvent = SystemEvent(playerId, "joined")
  def left(playerId: PlayerId): SystemEvent = SystemEvent(playerId, "left")
  def configUpdated(playerId: PlayerId): SystemEvent =
    SystemEvent(playerId, "config_updated")
  def paused(playerId: PlayerId): SystemEvent = SystemEvent(playerId, "paused")
  def resumed(playerId: PlayerId): SystemEvent = SystemEvent(playerId, "resumed")
  def afkReplaced(playerId: PlayerId): SystemEvent = SystemEvent(playerId, "afk_replaced")
  def strikesUpdated(playerId: PlayerId, strikes: Int): SystemEvent =
    SystemEvent(playerId, s"strikes_$strikes")
  def botToneChanged(
      botId: PlayerId,
      oldTone: BotTone,
      newTone: BotTone,
      changedBy: PlayerId
  ): SystemEvent =
    SystemEvent(
      botId,
      "bot_tone_changed",
      Some(BotToneChangedFields(oldTone, newTone, changedBy))
    )
