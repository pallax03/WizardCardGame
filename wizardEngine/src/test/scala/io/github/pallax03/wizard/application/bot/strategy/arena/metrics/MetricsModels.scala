package io.github.pallax03.wizard.application.bot.strategy.arena.metrics

import io.github.pallax03.wizard.application.bot.strategy.arena.metrics.MetricsFormatter.*

object MetricsModels:
  final case class SeatMatchResult(
                                    name: String,
                                    score: Int,
                                    winShare: Double, // 1.0 / winnerCount (splits ties)
                                    exactBids: Int,
                                    totalRounds: Int,
                                    bidAbsErrorSum: Int,
                                    bidBiasSum: Int, // signed (bid - tricks): + overbid, - underbid
                                    aiDecisions: Int,
                                    aiFallbacks: Int,
                                    latenciesNanos: Vector[Long],
                                    dealId: Int = 0
                                  )

  final case class BotBenchmarkStats(
                                      name: String,
                                      gamesPlayed: Int,
                                      winRate: Double, // per-seat win share %
                                      avgScore: Double,
                                      exactBidRate: Double,
                                      bidMae: Double,
                                      bidBias: Double, // + overbid, - underbid
                                      aiDecisions: Int,
                                      aiFallbacks: Int,
                                      fallbackRate: Option[Double], // None for non-AI bots (e.g. DumbBot)
                                      avgLatencyMs: Double,
                                      p95LatencyMs: Double,
                                      maxLatencyMs: Double = 0.0,
                                      scoreCi95: Double = 0.0,
                                      winRateCi95: Double = 0.0
                                    )

  final case class PairedDelta(
                                botA: String,
                                botB: String,
                                deals: Int,
                                scoreDelta: Double,
                                scoreCi95: Double,
                                winRateDelta: Double,
                                winRateCi95: Double
                              ):
    def isScoreSignificant: Boolean = deals >= 2 && math.abs(scoreDelta) > scoreCi95

    def isWinSignificant: Boolean = deals >= 2 && math.abs(winRateDelta) > winRateCi95

  final case class TournamentReport(
                                     stats: List[BotBenchmarkStats],
                                     pairedDeltas: List[PairedDelta]
                                   ):
    def report: String =
      val main = formatReport(stats)
      if pairedDeltas.isEmpty then main
      else s"$main\n\n${formatPairedDeltas(pairedDeltas)}"