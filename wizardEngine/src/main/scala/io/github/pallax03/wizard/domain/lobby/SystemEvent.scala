package io.github.pallax03.wizard.domain.lobby

import io.github.pallax03.wizard.domain.model.basic.PlayerId

/**
 * Represents infrastructure, connection presence, or administrative events concerning a lobby participant.
 *
 * @param playerId the player associated with this system notification.
 * @param action   the action or status tag (e.g. `"online"`, `"offline"`, `"afk_replaced"`, `"config_updated"`).
 */
case class SystemEvent(
    playerId: PlayerId,
    action: String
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
