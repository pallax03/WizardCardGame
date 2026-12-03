package io.github.pallax03.wizard.application.ports.outbound

import scala.concurrent.Future

import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.events.InvitationEvent

/** Payload published to the distributed bot task queue for each bot turn. */
final case class BotTask(lobbyId: LobbyId, invitation: InvitationEvent)

final case class BotTaskEntry(id: String, task: BotTask)

/** Outbound port for publishing, consuming, and acknowledging distributed bot turn tasks. */
trait BotTaskQueuePort:
  def init(): Future[Unit]
  def enqueue(lobbyId: LobbyId, invitation: InvitationEvent): Future[Unit]
  def poll(batchSize: Int): Future[List[BotTaskEntry]]
  def reclaim(idleMs: Long, batchSize: Int): Future[List[BotTaskEntry]]
  def ack(entryId: String): Future[Unit]
