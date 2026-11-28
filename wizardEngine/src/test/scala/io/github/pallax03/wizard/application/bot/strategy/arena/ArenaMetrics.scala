package io.github.pallax03.wizard.application.bot.strategy.arena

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
    val main = ArenaMetrics.formatReport(stats)
    if pairedDeltas.isEmpty then main
    else s"$main\n\n${ArenaMetrics.formatPairedDeltas(pairedDeltas)}"

object ArenaMetrics:
  private def ci95(values: Seq[Double]): Double =
    val n = values.size
    if n < 2 then 0.0
    else
      val mean = values.sum / n
      val variance = values.map(v => math.pow(v - mean, 2)).sum / (n - 1)
      1.96 * math.sqrt(variance / n)

  def aggregate(results: Seq[SeatMatchResult]): List[BotBenchmarkStats] =
    results
      .groupBy(_.name)
      .toList
      .map: (name, entries) =>
        val n = entries.size
        val totalRounds = entries.map(_.totalRounds).sum.toDouble
        val totalDecisions = entries.map(_.aiDecisions).sum
        val totalFallbacks = entries.map(_.aiFallbacks).sum
        val allLatencies = entries.flatMap(_.latenciesNanos).sorted
        val avgLatMs =
          if allLatencies.isEmpty then 0.0
          else (allLatencies.sum.toDouble / allLatencies.size) / 1e6
        val p95LatMs =
          if allLatencies.isEmpty then 0.0
          else allLatencies(((allLatencies.size - 1) * 0.95).toInt) / 1e6

        val byDeal = entries.groupBy(_.dealId).values.toSeq
        val dealScores = byDeal.map(es => es.map(_.score.toDouble).sum / es.size)
        val dealWins = byDeal.map(es => (es.map(_.winShare).sum / es.size) * 100.0)

        BotBenchmarkStats(
          name = name,
          gamesPlayed = n,
          winRate = (entries.map(_.winShare).sum / n) * 100.0,
          avgScore = entries.map(_.score.toDouble).sum / n,
          exactBidRate = (entries.map(_.exactBids).sum / totalRounds) * 100.0,
          bidMae = entries.map(_.bidAbsErrorSum).sum / totalRounds,
          bidBias = entries.map(_.bidBiasSum).sum / totalRounds,
          aiDecisions = totalDecisions,
          aiFallbacks = totalFallbacks,
          fallbackRate =
            if totalDecisions == 0 then None
            else Some((totalFallbacks.toDouble / totalDecisions) * 100.0),
          avgLatencyMs = avgLatMs,
          p95LatencyMs = p95LatMs,
          scoreCi95 = ci95(dealScores),
          winRateCi95 = ci95(dealWins)
        )
      .sortBy(-_.avgScore)

  def aggregateReport(results: Seq[SeatMatchResult]): TournamentReport =
    val stats = aggregate(results)
    val byNameDeal = results
      .groupBy(_.name)
      .view
      .mapValues(
        _.groupBy(_.dealId).view
          .mapValues { es =>
            (es.map(_.score.toDouble).sum / es.size, (es.map(_.winShare).sum / es.size) * 100.0)
          }
          .toMap
      )
      .toMap

    val deltas = for
      i <- stats.indices.toList
      j <- (i + 1) until stats.size
      a = stats(i).name
      b = stats(j).name
      mapA = byNameDeal.getOrElse(a, Map.empty)
      mapB = byNameDeal.getOrElse(b, Map.empty)
      commonDeals = mapA.keySet.intersect(mapB.keySet).toSeq.sorted
      if commonDeals.nonEmpty
    yield
      val scoreDiffs = commonDeals.map(d => mapA(d)._1 - mapB(d)._1)
      val winDiffs = commonDeals.map(d => mapA(d)._2 - mapB(d)._2)
      PairedDelta(
        botA = a,
        botB = b,
        deals = commonDeals.size,
        scoreDelta = scoreDiffs.sum / commonDeals.size,
        scoreCi95 = ci95(scoreDiffs),
        winRateDelta = winDiffs.sum / commonDeals.size,
        winRateCi95 = ci95(winDiffs)
      )

    TournamentReport(stats, deltas)

  def formatReport(stats: List[BotBenchmarkStats]): String =
    val header =
      f"${"Bot"}%-16s | ${"Games"}%5s | ${"Win%/s"}%6s | ${"AvgScore"}%8s | ${"±CI95"}%6s | ${"ExactBid%"}%9s | ${"MAE"}%5s | ${"Bias"}%6s | ${"Fallback%"}%9s | ${"AvgMs"}%6s | ${"P95Ms"}%6s"
    val sep = "-" * header.length
    val rows = stats.map: s =>
      val fbStr = s.fallbackRate.fold("N/A")(r => f"$r%8.2f%%")
      f"${s.name}%-16s | ${s.gamesPlayed}%5d | ${s.winRate}%5.1f%% | ${s.avgScore}%8.1f | ${s.scoreCi95}%6.1f | ${s.exactBidRate}%8.1f%% | ${s.bidMae}%5.2f | ${s.bidBias}%+6.2f | $fbStr%9s | ${s.avgLatencyMs}%6.2f | ${s.p95LatencyMs}%6.2f"
    (header +: sep +: rows).mkString("\n")

  def formatPairedDeltas(deltas: List[PairedDelta]): String =
    val header =
      f"${"Matchup (A - B)"}%-28s | ${"Deals"}%5s | ${"ΔScore (±CI95)"}%16s | ${"Sig"}%3s | ${"ΔWin% (±CI95)"}%16s | ${"Sig"}%3s"
    val sep = "-" * header.length
    val rows = deltas.map: d =>
      val sSig = if d.isScoreSignificant then "*" else "ns"
      val wSig = if d.isWinSignificant then "*" else "ns"
      val scoreStr = f"${d.scoreDelta}%+6.1f (±${d.scoreCi95}%4.1f)"
      val winStr = f"${d.winRateDelta}%+6.1f (±${d.winRateCi95}%4.1f)"
      f"${s"${d.botA} vs ${d.botB}"}%-28s | ${d.deals}%5d | $scoreStr%16s | $sSig%3s | $winStr%16s | $wSig%3s"
    ("Paired Deal Deltas (95% CI):" +: header +: sep +: rows).mkString("\n")

  extension (stats: List[BotBenchmarkStats]) def report: String = formatReport(stats)

export ArenaMetrics.*
