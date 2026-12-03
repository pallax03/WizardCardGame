package io.github.pallax03.wizard.application.services.bot.strategy.arena.runner

import scala.concurrent.{ExecutionContext, Future}

import io.github.pallax03.wizard.adapters.outbound.prolog.{
  TrackingPrologAdapter,
  WizardPrologEngine
}
import io.github.pallax03.wizard.application.ports.inbound.GameEnginePort
import io.github.pallax03.wizard.application.services.AIService
import io.github.pallax03.wizard.domain.lobby.{BotsDifficulty, LobbyId}
import io.github.pallax03.wizard.domain.model.core.GameAction
import io.github.pallax03.wizard.domain.model.events.InvitationEvent

final case class SeatInstance(
    resolveInvitation: (LobbyId, InvitationEvent) => Future[GameAction],
    decisions: () => Int = () => 0,
    fallbacks: () => Int = () => 0
)

final case class ArenaSeat(
    name: String,
    instantiate: (GameEnginePort, ExecutionContext) => SeatInstance
)

object ArenaSeat:
  def dumb: ArenaSeat = createBot(BotsDifficulty.Dumb)
  def hard: ArenaSeat = createBot(BotsDifficulty.Hard)
  def impossible: ArenaSeat = createBot(BotsDifficulty.Impossible)

  def createBot(
      difficulty: BotsDifficulty = BotsDifficulty.Hard
  ): ArenaSeat =
    val localEngine = ThreadLocal.withInitial(() => WizardPrologEngine())
    ArenaSeat(
      difficulty.toString.toLowerCase,
      (inbound, ec) =>
        given ExecutionContext = ec
        val adapter = new TrackingPrologAdapter(localEngine.get())
        val aiService = AIService(adapter, inbound)
        SeatInstance(
          (lobbyId, inv) => aiService.resolveBotInvitation(lobbyId, inv, difficulty),
          () => adapter.decisions,
          () => adapter.fallbacks
        )
    )

  extension (seat: ArenaSeat)
    infix def -(other: ArenaSeat): List[ArenaSeat] = List(seat, other)
    infix def vs(other: ArenaSeat): List[ArenaSeat] = List(seat, other, seat, other)
    infix def vs(other: ArenaSeat)(players: Int): List[ArenaSeat] =
      (0 until players).toList.map(i => if i % 2 == 0 then seat else other)

  extension (count: Int) infix def x(seat: ArenaSeat): List[ArenaSeat] = List.fill(count)(seat)
  extension (seats: List[ArenaSeat]) infix def -(other: ArenaSeat): List[ArenaSeat] = seats :+ other

export ArenaSeat.*
