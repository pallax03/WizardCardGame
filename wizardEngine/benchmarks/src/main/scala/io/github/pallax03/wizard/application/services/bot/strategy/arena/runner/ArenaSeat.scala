package io.github.pallax03.wizard.application.services.bot.strategy.arena.runner

import io.github.pallax03.wizard.adapters.outbound.prolog.{
  TrackingPrologAdapter,
  WizardPrologEngine
}
import io.github.pallax03.wizard.application.ports.inbound.GameEnginePort
import io.github.pallax03.wizard.application.services.bot.strategy.{BotStrategy, PrologBotStrategy}
import io.github.pallax03.wizard.domain.lobby.BotsDifficulty

final case class SeatInstance(
    strategy: BotStrategy,
    decisions: () => Int = () => 0,
    fallbacks: () => Int = () => 0
)

final case class ArenaSeat(name: String, instantiate: GameEnginePort => SeatInstance)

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
      inbound =>
        val adapter = new TrackingPrologAdapter(inbound, localEngine.get())
        SeatInstance(
          new PrologBotStrategy(adapter, difficulty),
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
