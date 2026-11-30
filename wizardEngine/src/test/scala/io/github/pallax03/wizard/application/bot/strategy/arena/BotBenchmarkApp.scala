package io.github.pallax03.wizard.application.bot.strategy.arena

import io.github.pallax03.wizard.application.bot.strategy.arena.runner.BotSelfPlayArena.*
import io.github.pallax03.wizard.engine.model.rules.RoundManager.getMaxRound

import scala.concurrent.ExecutionContext.Implicits.global

/** CLI entry point for on-demand duplicate-deal bot benchmarks (`sbt benchmark`). */
object BotBenchmarkApp:

  private final case class Config(
                                   preset: BenchmarkPreset = BenchmarkPreset.Ladder,
                                   deals: Int = 30,
                                   seed: Long = 42L,
                                   showHelp: Boolean = false
                                 )

  def main(args: Array[String]): Unit =
    val cfg = parseArgs(args.toList, Config())
    if cfg.showHelp then printUsage()
    else
      cfg.preset.runs.foreach: (label, seats) =>
        val players = seats.size
        val totalRounds = getMaxRound(players)
        println(
          s"\n=== Benchmark $label: ${cfg.preset.description} | ${cfg.deals} deals (${cfg.deals * players} games) | ${players}p x ${totalRounds}r | seed=${cfg.seed} ==="
        )
        println(seats.play(cfg.deals, cfg.seed).report)

  @scala.annotation.tailrec
  private def parseArgs(args: List[String], acc: Config): Config = args match
    case Nil                             => acc
    case ("help" | "--help" | "-h") :: _ => acc.copy(showHelp = true)
    case "--deals" :: n :: tail          => parseArgs(tail, acc.copy(deals = n.toInt))
    case "--max_deals" :: tail           => parseArgs(tail, acc.copy(deals = 100))
    case "--seed" :: s :: tail           => parseArgs(tail, acc.copy(seed = s.toLong))
    case name :: tail =>
      BenchmarkPreset.fromCli(name) match
        case Some(p) => parseArgs(tail, acc.copy(preset = p))
        case None =>
          throw new IllegalArgumentException(s"Unknown argument: $name (run: sbt \"benchmark help\")")

  private def printUsage(): Unit =
    println("Usage: sbt \"benchmark [preset] [--deals <int> | --max_deals] [--seed <long>]\"\n")
    println("--deals N: number of duplicate deals (default: 30), --max_deals: 100 deals")
    println("Available presets:")
    BenchmarkPreset.values.foreach: p =>
      println(f"  ${p.cliName}%-20s ${p.description}")