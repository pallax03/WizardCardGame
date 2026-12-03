package io.github.pallax03.wizard.adapters.outbound.prolog

import io.github.pallax03.wizard.adapters.outbound.prolog.PrologEngine
import io.github.pallax03.wizard.domain.model.basic.cards.Card.Color

import alice.tuprolog.Prolog

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class PrologEngineIntegrationSpec extends AnyWordSpec with Matchers:

  import PrologEngine.given

  "PrologEngine" should:
    "resolve queries and return empty variable maps on failed solutions" in:
      val engine = PrologEngine.buildEngine("")
      engine("member(2, [1, 2, 3])").headOption.exists(_.isSuccess) shouldBe true

      val failed = engine("member(4, [1, 2, 3])")
      failed.headOption.exists(_.isSuccess) shouldBe false
      failed.take(1).map(PrologEngine.extractVars).toList shouldBe List()

      val rawSolver = Prolog()
      PrologEngine.extractVars(rawSolver.solve("fail.")) shouldBe Map.empty

    "stream multiple solutions lazily via backtracking" in:
      val theory = """
          color(red).
          color(blue).
          color(green).
          color(yellow).
      """
      val engine = PrologEngine.buildEngine(theory)
      val results = engine("color(C)").take(4).map(PrologEngine.extractVars).toList
      results.map(_("C").toString) should contain theSameElementsAs Color.values
        .map(_.toString.toLowerCase)
        .toList

    "load classpath Prolog theory resources via loadFromResources" in:
      val theory = PrologEngine.loadFromResources(Seq("prolog/core/domain.pl"))
      val engine = PrologEngine.buildEngine(theory)
      val colors =
        engine("valid_color(C)").take(4).map(PrologEngine.extractVars(_).apply("C").toString).toList
      colors should contain theSameElementsAs Color.values.map(_.toString.toLowerCase).toList
