package io.github.pallax03.wizard

import com.tngtech.archunit.core.importer.{ClassFileImporter, ImportOption}
import com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class HexagonalArchSpec extends AnyWordSpec with Matchers:

  private val basePkg = "io.github.pallax03.wizard"
  private val ioPackages = Array(
    "io.vertx..",
    "io.circe..",
    "sttp.tapir..",
    "sttp.apispec..",
    "alice.tuprolog.."
  )

  private val productionClasses = ClassFileImporter()
    .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
    .importPackages(basePkg)

  private def assertNoDependenciesOn(sourcePkg: String, forbiddenPkgs: String*): Unit =
    noClasses()
      .that()
      .resideInAPackage(sourcePkg)
      .should()
      .dependOnClassesThat()
      .resideInAnyPackage(forbiddenPkgs*)
      .check(productionClasses)

  "Hexagonal architecture" when:
    "checking domain.model" should:
      "not depend on outer hexagonal layers or domain.lobby" in:
        assertNoDependenciesOn(
          s"$basePkg.domain.model..",
          s"$basePkg.domain.lobby..",
          s"$basePkg.application..",
          s"$basePkg.presentation..",
          s"$basePkg.adapters..",
          s"$basePkg.util.."
        )

      "not depend on I/O, HTTP, or serialization libraries" in:
        assertNoDependenciesOn(s"$basePkg.domain.model..", ioPackages*)

    "checking domain.lobby" should:
      "remain decoupled from application, presentation, adapters, and I/O frameworks" in:
        assertNoDependenciesOn(
          s"$basePkg.domain.lobby..",
          Seq(
            s"$basePkg.application..",
            s"$basePkg.presentation..",
            s"$basePkg.adapters..",
            s"$basePkg.util.."
          ) ++ ioPackages*
        )

    "checking application" should:
      "remain independent from adapters, presentation, and infrastructure frameworks" in:
        assertNoDependenciesOn(
          s"$basePkg.application..",
          Seq(
            s"$basePkg.adapters..",
            s"$basePkg.presentation.."
          ) ++ ioPackages*
        )

    "checking presentation" should:
      "not depend on outbound adapters, Vert.x, or Prolog" in:
        assertNoDependenciesOn(
          s"$basePkg.presentation..",
          s"$basePkg.adapters.outbound..",
          "io.vertx..",
          "alice.tuprolog.."
        )

      "keep domain codecs decoupled from adapters" in:
        assertNoDependenciesOn(
          s"$basePkg.presentation.domain..",
          s"$basePkg.adapters.."
        )

    "checking adapters.inbound" should:
      "not depend on outbound adapters or Vert.x Redis clients" in:
        assertNoDependenciesOn(
          s"$basePkg.adapters.inbound..",
          s"$basePkg.adapters.outbound..",
          "io.vertx.redis.."
        )

    "checking adapters.outbound" should:
      "not depend on inbound adapters" in:
        assertNoDependenciesOn(
          s"$basePkg.adapters.outbound..",
          s"$basePkg.adapters.inbound.."
        )
