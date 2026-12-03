package io.github.pallax03.wizard.adapters.outbound.prolog

import io.github.pallax03.wizard.adapters.outbound.prolog.WizardTermMapper.OppSnapshot
import io.github.pallax03.wizard.domain.lobby.BotsDifficulty
import io.github.pallax03.wizard.domain.model.basic.*

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class WizardTermMapperSpec extends AnyWordSpec with Matchers:

  import gameplay.{Table, Trump}
  import WizardTermMapper.*

  "WizardTermMapper" when:
    "mapping difficulty to term" should:
      "map all BotsDifficulty variants" in:
        difficultyTerm(BotsDifficulty.Dumb) shouldBe "dumb"
        difficultyTerm(BotsDifficulty.Hard) shouldBe "hard"
        difficultyTerm(BotsDifficulty.Impossible) shouldBe "impossible"

    "mapping color to term" should:
      "map all Card.Color values and none" in:
        colorTerm(Red) shouldBe "red"
        colorTerm(Green) shouldBe "green"
        colorTerm(Yellow) shouldBe "yellow"
        colorTerm(Blue) shouldBe "blue"
        colorTerm(Option.empty) shouldBe NO_VALUE

    "mapping trump to term" should:
      "map Absent, Jester, Standard, WizardUnresolved, and WizardResolved" in:
        trumpColorTerm(Trump.Absent) shouldBe NO_VALUE
        trumpColorTerm(Trump(jester)) shouldBe NO_VALUE
        trumpColorTerm(Option(Five of Red).asTrump) shouldBe "red"
        trumpColorTerm(Trump(wizard)) shouldBe NO_VALUE
        trumpColorTerm(Trump(wizard).resolveWizard(Green).toOption.get) shouldBe "green"

    "mapping card and cards to term" should:
      "map none, special cards, standard cards, and card lists" in:
        cardTerm(Option.empty) shouldBe NO_VALUE
        cardTerm(jester) shouldBe "jester"
        cardTerm(wizard) shouldBe "wizard"
        cardTerm(Five of Red) shouldBe "card(5,red)"
        cardsTerm((Five of Red) - wizard - jester) shouldBe "[card(5,red),wizard,jester]"

    "mapping composite Prolog context, bid_state, and play_state" should:
      val p1 = PlayerId(1)
      val p2 = PlayerId(2)
      val p3 = PlayerId(3)

      "format game_ctx term" in:
        gameCtxTerm(2, 15, List(p1, p2, p3), p1, List(p1 -> 20, p2 -> -10, p3 -> 0)) shouldBe
          "game_ctx(2,15,[1,2,3],1,[score(1,20),score(2,-10),score(3,0)])"

      "format bid_state term" in:
        bidStateTerm(
          hand = List(Five of Red, wizard),
          trump = Option(Ten of Blue).asTrump,
          seatIndex = 1,
          bidsPlaced = 1,
          otherBidsSum = 2,
          oppBids = List(p2 -> 2)
        ) shouldBe "bid_state([card(5,red),wizard],blue,card(10,blue),1,1,2,[bid(2,2)])"

      "format play_state term with table plays, trick history, and opponent snapshots" in:
        val hist = List(
          Table.empty + (p2 plays (Three of Green)) + (p3 plays jester),
          Table.empty + (p3 plays wizard)
        )
        playStateTerm(
          hand = List(Five of Red),
          tablePlays = List(p2 -> (Ten of Blue)),
          trickHistory = hist,
          trump = Trump.Absent,
          myBid = 1,
          myTricks = 0,
          remainingOpps = List(p3),
          allOpps = List(OppSnapshot(p2, 1, 0, 0, 80), OppSnapshot(p3, 0, 1, 1, 45))
        ) shouldBe
          "play_state([card(5,red)],[play(2,card(10,blue))],[[play(2,card(3,green)),play(3,jester)],[play(3,wizard)]],none,none,1,0,[3],[opp(2,1,0,0,80),opp(3,0,1,1,45)])"
