package io.github.pallax03.wizard.application.services.bot.strategy.arena.metrics

import io.github.pallax03.wizard.application.services.bot.strategy.arena.metrics.MetricsModels.{
  BotBenchmarkStats,
  PairedDelta
}

object MetricsFormatter:
  def formatReport(stats: List[BotBenchmarkStats]): String =
    val header =
      f"${"Bot"}%-16s | ${"Games"}%5s | ${"Win%/s"}%6s | ${"AvgScore"}%8s | ${"±CI95"}%6s | ${"ExactBid%"}%9s | ${"MAE"}%5s | ${"Bias"}%6s | ${"Fallback%"}%9s | ${"AvgMs"}%6s | ${"P95Ms"}%6s | ${"MaxMs"}%7s"
    val sep = "-" * header.length
    val rows = stats.map: s =>
      val fbStr = s.fallbackRate.fold("N/A")(r => f"$r%8.2f%%")
      f"${s.name}%-16s | ${s.gamesPlayed}%5d | ${s.winRate}%5.1f%% | ${s.avgScore}%8.1f | ${s.scoreCi95}%6.1f | ${s.exactBidRate}%8.1f%% | ${s.bidMae}%5.2f | ${s.bidBias}%+6.2f | $fbStr%9s | ${s.avgLatencyMs}%6.2f | ${s.p95LatencyMs}%6.2f | ${s.maxLatencyMs}%7.1f"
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
