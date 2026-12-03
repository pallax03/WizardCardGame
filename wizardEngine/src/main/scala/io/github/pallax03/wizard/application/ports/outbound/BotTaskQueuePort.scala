package io.github.pallax03.wizard.application.ports.outbound

import scala.concurrent.Future

import io.github.pallax03.wizard.domain.lobby.BotTask

final case class BotTaskEntry(id: String, task: BotTask)

/** Outbound port for consuming and acknowledging distributed bot turn tasks. */
trait BotTaskQueuePort:
  def init(): Future[Unit]
  def poll(batchSize: Int): Future[List[BotTaskEntry]]
  def reclaim(idleMs: Long, batchSize: Int): Future[List[BotTaskEntry]]
  def ack(entryId: String): Future[Unit]
