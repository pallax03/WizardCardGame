package io.github.pallax03.wizard.application.services.bot.strategy.arena.metrics

import io.github.pallax03.wizard.application.services.bot.strategy.arena.metrics.MetricsModels.*

object MetricsAggregator:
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
        val maxLatMs =
          if allLatencies.isEmpty then 0.0
          else allLatencies.last / 1e6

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
          maxLatencyMs = maxLatMs,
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
