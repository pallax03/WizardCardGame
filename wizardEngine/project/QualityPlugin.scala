import sbt.*
import sbt.Keys.*
import scalafix.sbt.ScalafixPlugin
import scoverage.ScoverageKeys.*
import scoverage.ScoverageSbtPlugin

object QualityPlugin extends AutoPlugin {
  override def requires: Plugins = ScalafixPlugin && ScoverageSbtPlugin

  private val BasePkg = "io.github.pallax03.wizard"
  private val AllProjects = Seq("root", "integration", "benchmarks")

  private def acrossAll(cmd: String): String =
    AllProjects.map(p => s"$p / $cmd").mkString("; ")

  override def buildSettings: Seq[Def.Setting[?]] =
    addCommandAlias("formatAll", s"${acrossAll("scalafmtAll")}; scalafmtSbt") ++
      addCommandAlias(
        "format",
        s"${acrossAll("scalafmtAll")}; scalafmtSbt; ${acrossAll("scalafixAll")}"
      ) ++
      addCommandAlias(
        "check",
        s"${acrossAll("scalafmtCheckAll")}; scalafmtSbtCheck; ${acrossAll("scalafixAll --check")}; ${acrossAll("Test / compile")}; root / test"
      ) ++
      addCommandAlias(
        "checkCoverage",
        s"${acrossAll("scalafmtCheckAll")}; scalafmtSbtCheck; ${acrossAll("scalafixAll --check")}; ${acrossAll("Test / compile")}; set root / coverageEnabled := true; root / test; root / coverageReport; set root / coverageEnabled := false"
      ) ++
      addCommandAlias("testAll", "root / test; integration / test") ++
      addCommandAlias(
        "benchmark",
        "benchmarks / runMain io.github.pallax03.wizard.application.services.bot.strategy.arena.BotBenchmarkApp"
      ) ++
      Seq(
        scalacOptions := Seq(
          "-deprecation",
          "-feature",
          "-unchecked",
          "-Wunused:all",
          "-Werror",
          "-language:implicitConversions",
          "-Wconf:msg=not declared infix:s",
          "-Wconf:msg=Skipping coverage instrumentation:s"
        )
      )

  override def projectSettings: Seq[Def.Setting[?]] = Seq(
    Compile / packageDoc / publishArtifact := false,
    Compile / scalacOptions ++= Seq("-Wvalue-discard", "-Wnonunit-statement"),
    Test / scalacOptions --= Seq("-Wvalue-discard", "-Wnonunit-statement"),
    semanticdbEnabled := true,
    coverageMinimumStmtTotal := 75,
    coverageFailOnMinimum := true,
    coverageExcludedPackages := Seq(
      s"$BasePkg.Main",
      s"$BasePkg.adapters.ChannelsKeys.*",
      s"$BasePkg.adapters.inbound.bot.BotManagerVerticle.*",
      s"$BasePkg.adapters.inbound.timer.TurnTimerVerticle.*",
      s"$BasePkg.adapters.inbound.ws.*",
      s"$BasePkg.adapters.inbound.http.(HttpServerVerticle|JoinLobbyRequest|PublicPlayerInfo|LobbyStateResponse|AuthLobbyPlayer).*",
      s"$BasePkg.adapters.outbound.redis.(RedisCasScripts|RedisGameRecoveryAdapter|RedisPubSubAdapter|RedisTurnTimerAdapter|RedisUtil).*",
      s"$BasePkg.adapters.outbound.prolog.PrologEngine.*",
      s"$BasePkg.application.ports.outbound.PubSubPort.*"
    ).mkString(";")
  )
}
