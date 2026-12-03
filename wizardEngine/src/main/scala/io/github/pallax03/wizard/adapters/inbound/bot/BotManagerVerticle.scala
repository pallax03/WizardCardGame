package io.github.pallax03.wizard.adapters.inbound.bot

import scala.concurrent.ExecutionContext.Implicits.global

import io.vertx.core.AbstractVerticle

import io.github.pallax03.wizard.application.services.bot.BotTurnService
import io.github.pallax03.wizard.util.FutureSyntax.*

/** Humble Object Vert.x verticle scheduling periodic polls and reclaims on [[BotTurnService]]. */
class BotManagerVerticle(service: BotTurnService) extends AbstractVerticle:

  override def start(): Unit =
    service
      .init()
      .onComplete: _ =>
        vertx.schedulePeriodic(BotTurnService.POLL_INTERVAL_MS)(
          service.poll().fireAndForget("bot poll")
        )
        vertx.schedulePeriodic(BotTurnService.CLAIM_CHECK_INTERVAL_MS)(
          service.reclaim().fireAndForget("bot reclaim")
        )
