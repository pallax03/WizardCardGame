package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.{ExecutionContext, Future}
import scala.jdk.CollectionConverters.*

import cats.syntax.all.*

import io.vertx.redis.client.{Command, Redis, Request, Response}

import io.github.pallax03.wizard.adapters.ChannelsKeys
import io.github.pallax03.wizard.application.ports.outbound.{
  BotTask,
  BotTaskEntry,
  BotTaskQueuePort
}
import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.events.InvitationEvent
import io.github.pallax03.wizard.presentation.internal.BotTaskCodecs.given
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*
import io.github.pallax03.wizard.util.FutureSyntax.*
import io.github.pallax03.wizard.util.WizardLogger

/** Redis Streams-backed [[BotTaskQueuePort]] using consumer groups (`XREADGROUP` / `XAUTOCLAIM`). */
class RedisBotTaskQueueAdapter(
    redisClient: Redis,
    consumerId: String = s"bot-${java.util.UUID.randomUUID()}"
)(using ExecutionContext)
    extends BotTaskQueuePort:

  import RedisBotTaskQueueAdapter.*

  override def init(): Future[Unit] = ensureConsumerGroup("$")

  override def enqueue(lobbyId: LobbyId, invitation: InvitationEvent): Future[Unit] =
    val req = Request
      .cmd(Command.XADD)
      .arg(ChannelsKeys.BOT_TASKS_STREAM)
      .arg("*")
      .arg("data")
      .arg(BotTask(lobbyId, invitation).toJson)
    redisClient.send(req).asScala.void

  private[redis] def ensureConsumerGroup(startId: String): Future[Unit] =
    redisClient
      .send(
        Request
          .cmd(Command.XGROUP)
          .arg("CREATE")
          .arg(ChannelsKeys.BOT_TASKS_STREAM)
          .arg(ChannelsKeys.BOT_CONSUMER_GROUP)
          .arg(startId)
          .arg("MKSTREAM")
      )
      .asScala
      .void
      .recoverWith:
        case err if isBusyGroupError(err) => Future.unit

  private def recoverMissingGroup(
      op: String
  ): PartialFunction[Throwable, Future[List[BotTaskEntry]]] =
    case err if isNoGroupError(err) =>
      WizardLogger.warn(s"Consumer group missing during $op, recreating stream group from 0")
      ensureConsumerGroup("0")
        .recover: e =>
          WizardLogger.error(s"Consumer group recreation failed during $op: ${e.getMessage}")
        .as(Nil)
    case err =>
      WizardLogger.error(s"Redis $op failed: ${err.getMessage}")
      Future.successful(Nil)

  override def poll(batchSize: Int): Future[List[BotTaskEntry]] =
    redisClient
      .send(
        Request
          .cmd(Command.XREADGROUP)
          .arg("GROUP")
          .arg(ChannelsKeys.BOT_CONSUMER_GROUP)
          .arg(consumerId)
          .arg("COUNT")
          .arg(batchSize.toString)
          .arg("STREAMS")
          .arg(ChannelsKeys.BOT_TASKS_STREAM)
          .arg(">")
      )
      .asScala
      .map: resp =>
        if resp == null then Nil
        else
          val entries =
            try resp.get(ChannelsKeys.BOT_TASKS_STREAM)
            catch case _: Exception => Option(resp.get(0)).map(_.get(1)).orNull
          if entries == null then Nil else entries.asScala.toList.flatMap(parseEntry)
      .recoverWith(recoverMissingGroup("poll"))

  override def reclaim(idleMs: Long, batchSize: Int): Future[List[BotTaskEntry]] =
    redisClient
      .send(
        Request
          .cmd(Command.XAUTOCLAIM)
          .arg(ChannelsKeys.BOT_TASKS_STREAM)
          .arg(ChannelsKeys.BOT_CONSUMER_GROUP)
          .arg(consumerId)
          .arg(idleMs.toString)
          .arg("0-0")
          .arg("COUNT")
          .arg(batchSize.toString)
      )
      .asScala
      .map: resp =>
        if resp != null && resp.get(1) != null then resp.get(1).asScala.toList.flatMap(parseEntry)
        else Nil
      .recoverWith(recoverMissingGroup("reclaim"))

  override def ack(entryId: String): Future[Unit] =
    redisClient
      .send(
        Request
          .cmd(Command.XACK)
          .arg(ChannelsKeys.BOT_TASKS_STREAM)
          .arg(ChannelsKeys.BOT_CONSUMER_GROUP)
          .arg(entryId)
      )
      .asScala
      .void

  private def parseEntry(entry: Response): Option[BotTaskEntry] =
    try
      val entryId = entry.get(0).toString
      val fields = entry.get(1)
      val dataJson =
        try fields.get(1).toString
        catch case _: Exception => fields.get("data").toString
      dataJson.decodeAs[BotTask] match
        case Right(task) => Some(BotTaskEntry(entryId, task))
        case Left(_) =>
          ack(entryId).fireAndForget("ack malformed bot task")
          None
    catch
      case e: Exception =>
        WizardLogger.error(s"Entry parse failed: ${e.getMessage}")
        None

object RedisBotTaskQueueAdapter:
  private[redis] def isNoGroupError(err: Throwable): Boolean =
    Option(err.getMessage).exists(_.contains("NOGROUP"))

  private[redis] def isBusyGroupError(err: Throwable): Boolean =
    Option(err.getMessage).exists(_.contains("BUSYGROUP"))
