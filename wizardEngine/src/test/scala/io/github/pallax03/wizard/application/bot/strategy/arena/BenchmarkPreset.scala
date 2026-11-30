package io.github.pallax03.wizard.application.bot.strategy.arena

import io.github.pallax03.wizard.application.bot.strategy.arena.runner.ArenaSeat
import io.github.pallax03.wizard.application.bot.strategy.arena.runner.ArenaSeat.*

enum BenchmarkPreset(
                      val cliName: String,
                      val description: String,
                    ):
  case Ladder           extends BenchmarkPreset("ladder", "Full suite (tiers + matchups)")
  case Tiers            extends BenchmarkPreset("tiers", "3p: impossible vs hard vs dumb")
  case HardVsDumb       extends BenchmarkPreset("hard-vs-dumb", "4p: hard vs dumb")
  case ImpossibleVsHard extends BenchmarkPreset("impossible-vs-hard", "4p: impossible vs hard")
  case ImpossibleVsDumb extends BenchmarkPreset("impossible-vs-dumb", "4p: impossible vs dumb")
  case HardMirror       extends BenchmarkPreset("hard-mirror", "4p mirror: all hard")

  def runs: List[(String, List[ArenaSeat])] = this match
    case Ladder           => List(Tiers, HardVsDumb, ImpossibleVsHard).flatMap(_.runs)
    case Tiers            => List(cliName -> (impossible - hard - dumb))
    case HardVsDumb       => List(cliName -> (hard vs dumb))
    case ImpossibleVsHard => List(cliName -> (impossible vs hard))
    case ImpossibleVsDumb => List(cliName -> (impossible vs dumb))
    case HardMirror       => List(cliName -> (4 x hard))

object BenchmarkPreset:
  def fromCli(name: String): Option[BenchmarkPreset] =
    values.find(_.cliName.equalsIgnoreCase(name))