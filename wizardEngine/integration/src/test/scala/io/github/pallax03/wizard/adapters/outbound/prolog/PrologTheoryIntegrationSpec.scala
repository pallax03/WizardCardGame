package io.github.pallax03.wizard.adapters.outbound.prolog

import scala.util.Random

import io.github.pallax03.wizard.adapters.outbound.prolog.PrologEngine
import io.github.pallax03.wizard.adapters.outbound.prolog.WizardTermMapper.OppSnapshot
import io.github.pallax03.wizard.domain.lobby.BotsDifficulty
import io.github.pallax03.wizard.domain.model.basic.*
import io.github.pallax03.wizard.domain.model.basic.cards.{Card, Deck}
import io.github.pallax03.wizard.domain.model.basic.gameplay.{Table, Trump}
import io.github.pallax03.wizard.domain.model.rules.TableRules.*

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class PrologTheoryIntegrationSpec extends AnyWordSpec with Matchers:

  import BasicTestDSL.*

  private val engine = WizardPrologEngine()
  private val solver = PrologEngine.buildEngine(WizardPrologEngine.defaultTheory)

  private val p1 = PlayerId(1)
  private val p2 = PlayerId(2)
  private val p3 = PlayerId(3)
  private val p4 = PlayerId(4)
  private val turnOrder = List(p1, p2, p3, p4)
  private val baseScores = turnOrder.map(_ -> 0)

  "Prolog theory (api.pl)" when:
    "choosing trump color" should:
      "return a valid color deterministically across all difficulty tiers" in:
        val standardHand = ((Two of Red) - (Five of Red) - (Ten of Blue) - wizard).asHand
        val specialHand = (wizard - jester - wizard).asHand

        BotsDifficulty.values.foreach: tier =>
          val c1 = engine.chooseTrumpColor(tier, standardHand, 4, 15, turnOrder, p1, baseScores, 7)
          val c2 = engine.chooseTrumpColor(tier, standardHand, 4, 15, turnOrder, p1, baseScores, 7)
          c1 shouldBe defined
          c1 shouldBe c2
          Card.Color.values should contain(c1.get)

          val special =
            engine.chooseTrumpColor(tier, specialHand, 3, 15, turnOrder, p1, baseScores, 7)
          special shouldBe defined
          Card.Color.values should contain(special.get)

    "placing and adjusting bids" should:
      "keep bids within [0, hand.size] across trump variants and tiers" in:
        val hand = ((One of Red) - (Four of Red) - wizard - (Twelve of Yellow)).asHand
        val trumps = List(
          Option(One of Yellow).asTrump,
          Trump.Absent,
          Option(jester).asTrump,
          Trump(wizard).resolveWizard(Blue).toOption.get
        )

        for
          tier <- BotsDifficulty.values
          trump <- trumps
        do
          val bid =
            engine.placeBid(tier, hand, trump, 1, 1, 1, Nil, 4, 15, turnOrder, p1, baseScores, 11)
          bid shouldBe defined
          bid.get should be >= 0
          bid.get should be <= hand.toList.size

      "never return the rejected bid and stay within [0, hand.size] in adjustBid" in:
        val hand = ((Two of Red) - jester - wizard - (Ten of Blue)).asHand
        val trump = Option(Five of Red).asTrump

        for
          tier <- BotsDifficulty.values
          rejected <- 0 to hand.toList.size
        do
          val adjusted =
            engine.adjustBid(
              tier,
              hand,
              trump,
              3,
              3,
              2,
              Nil,
              rejected,
              4,
              15,
              turnOrder,
              p1,
              baseScores,
              13
            )
          adjusted shouldBe defined
          adjusted.get should not be rejected
          adjusted.get should be >= 0
          adjusted.get should be <= hand.toList.size

    "selecting best playable card" should:
      "always return a legal card deterministically across seeded random states for all tiers" in:
        val rng = new Random(12345L)
        val opponents = List(p2, p3, p4)
        for _ <- 1 to 15 do
          val handSize = 1 + rng.nextInt(8)
          val deck = Deck.create(rng).cards
          val hand = deck.take(handSize).asHand
          val tablePlaysCount = rng.nextInt(opponents.size + 1)
          val remainingCount = opponents.size - tablePlaysCount
          val remainingOpps = opponents.take(remainingCount)
          val alreadyPlayedOpps = opponents.drop(remainingCount)
          val tablePlays = alreadyPlayedOpps.zip(deck.slice(handSize, handSize + tablePlaysCount))
          val alreadyPlayedIds = alreadyPlayedOpps.toSet
          val table = tablePlays.foldLeft(Table.empty) { case (t, (pid, c)) => t + (pid, c) }
          val rawTrump =
            if rng.nextInt(4) == 0 then Trump.Absent
            else Option(deck(handSize + tablePlaysCount)).asTrump
          val trump = rawTrump match
            case u: Trump.WizardUnresolved =>
              u.resolveWizard(Card.Color.values(rng.nextInt(4))).toOption.get
            case other => other
          val myBid = rng.nextInt(handSize + 1)
          val allOpps = opponents.map: pid =>
            val cardsLeft =
              if alreadyPlayedIds.contains(pid) then (handSize - 1).max(0) else handSize
            OppSnapshot(pid, 1, 0, cardsLeft, 75)

          BotsDifficulty.values.foreach: tier =>
            val chosen = engine.bestCard(
              difficulty = tier,
              hand = hand,
              tablePlays = tablePlays,
              trickHistory = Nil,
              trump = trump,
              myBid = myBid,
              myTricks = 0,
              remainingOpps = remainingOpps,
              allOpps = allOpps,
              roundNumber = handSize,
              maxRounds = 15,
              turnOrder = turnOrder,
              myPid = p1,
              scores = baseScores,
              seed = 99
            )
            val chosen2 = engine.bestCard(
              difficulty = tier,
              hand = hand,
              tablePlays = tablePlays,
              trickHistory = Nil,
              trump = trump,
              myBid = myBid,
              myTricks = 0,
              remainingOpps = remainingOpps,
              allOpps = allOpps,
              roundNumber = handSize,
              maxRounds = 15,
              turnOrder = turnOrder,
              myPid = p1,
              scores = baseScores,
              seed = 99
            )
            withClue(
              s"tier=$tier hand=$hand table=$tablePlays trump=$trump remaining=$remainingOpps allOpps=$allOpps -> "
            ):
              chosen shouldBe defined
              chosen shouldBe chosen2
              hand.legalCards(table) should contain(chosen.get)

    "verifying core/rules.pl parity with Wizard domain rules" should:
      "derive follow state accurately for empty, jester-led, suit-led, and wizard-led tricks" in:
        val cases = List(
          "trick_follow_state([], S)" -> "unset",
          "trick_follow_state([play(1, jester)], S)" -> "unset",
          "trick_follow_state([play(1, jester), play(2, card(5, blue))], S)" -> "suit(blue)",
          "trick_follow_state([play(1, wizard), play(2, card(5, blue))], S)" -> "open",
          "trick_follow_state([play(1, jester), play(2, wizard), play(3, card(5, blue))], S)" -> "open"
        )
        cases.foreach: (goal, expected) =>
          val vars = PrologEngine.extractVars(solver(goal).head)
          vars("S").toString shouldBe expected

      "resolve trick winners according to official Wizard rules" in:
        val firstWiz = solver(
          "resolve_trick([play(1, card(13, red)), play(2, wizard), play(3, wizard)], red, W, _)"
        ).head
        PrologEngine.extractVars(firstWiz)("W").toString shouldBe "2"

        val allJesters = solver(
          "resolve_trick([play(1, jester), play(2, jester), play(3, jester)], blue, W, _)"
        ).head
        PrologEngine.extractVars(allJesters)("W").toString shouldBe "1"

        val trumpWins = solver(
          "resolve_trick([play(1, card(13, yellow)), play(2, card(1, red)), play(3, card(10, green))], red, W, _)"
        ).head
        PrologEngine.extractVars(trumpWins)("W").toString shouldBe "2"

      "compute round_score matching ScoringRules" in:
        PrologEngine.extractVars(solver("round_score(3, 3, P)").head)("P").toString shouldBe "50"
        PrologEngine.extractVars(solver("round_score(0, 0, P)").head)("P").toString shouldBe "20"
        PrologEngine.extractVars(solver("round_score(2, 4, P)").head)("P").toString shouldBe "-20"

    "evaluating public api.pl determinism" should:
      "produce exactly one solution for every public API predicate across all tiers" in:
        val ctx = "game_ctx(4,15,[1,2,3],1,[score(1,0),score(2,0),score(3,0)])"
        val bidState = "bid_state([card(13,red),wizard,jester],blue,card(5,blue),1,1,1,[])"
        val playState =
          "play_state([card(11,yellow),wizard],[play(2,card(10,yellow))],[],card(5,red),red,2,0,[3],[opp(2,1,0,2,80),opp(3,1,0,2,80)])"

        val goals = List("dumb", "hard", "impossible").flatMap: tier =>
          List(
            s"choose_trump($tier, [card(1,red),card(2,red),wizard], $ctx, 7, C)",
            s"place_bid($tier, $bidState, $ctx, 7, B)",
            s"adjust_bid($tier, $bidState, $ctx, 1, 7, B)",
            s"play_card($tier, $playState, $ctx, 7, C)"
          )

        goals.foreach: goal =>
          withClue(s"Goal failed determinism: $goal -> "):
            solver(goal).take(2).count(_.isSuccess) shouldBe 1
