package io.github.pallax03.wizard.adapters.outbound.prolog

import io.github.pallax03.wizard.application.ports.outbound.StubInboundPort
import io.github.pallax03.wizard.application.services.ai.AIService
import io.github.pallax03.wizard.domain.lobby.defaultLobbyId
import io.github.pallax03.wizard.domain.model.basic.*
import io.github.pallax03.wizard.domain.model.basic.bidding.{Bids, Tricks}
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.basic.gameplay.{Round, Table}
import io.github.pallax03.wizard.domain.model.core.state.{
  GameState,
  PlayerCoreState,
  ServerCoreState
}
import io.github.pallax03.wizard.domain.model.rules.BiddingRules.*
import io.github.pallax03.wizard.domain.model.rules.TableRules.*

import org.scalatest.EitherValues
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class WizardPrologAdapterIntegrationSpec extends AsyncWordSpec with Matchers with EitherValues:

  private val sharedEngine = WizardPrologEngine()

  "WizardPrologAdapter (with real tuProlog)" when:
    val p1 = PlayerId(1)
    val p2 = PlayerId(2)
    val p3 = PlayerId(3)
    val players = List(p1, p2, p3)
    val sampleHand = ((Two of Blue) - (Ten of Red) - wizard).asHand
    val baseCore = PlayerCoreState.from(
      ServerCoreState
        .initialize(players, Round.start)
        .copy(hands = handsOf(p1 holds sampleHand.toList), trump = Option(Five of Green).asTrump),
      p1
    )

    def adapterFor(
        state: io.github.pallax03.wizard.domain.model.core.state.PlayerGameState
    ): AIService =
      AIService(WizardPrologAdapter(sharedEngine, () => 42), StubInboundPort.returning(state))

    "in ChoosingTrump phase" should:
      "suggest a valid trump color" in:
        adapterFor(GameState.ChoosingTrump(baseCore))
          .resolvedTrumpColor(defaultLobbyId, p1)
          .map: res =>
            Card.Color.values should contain(res.value.get)

    "in Bidding phase" should:
      "adjust bid automatically when the initial Prolog estimate violates the Hook Rule" in:
        val priorBids = Bids.empty + (p1 place 0) + (p2 place 1)
        val state = GameState.Bidding(
          baseCore.copy(hand = (Two of Blue).asHand, trump = Option(jester).asTrump),
          priorBids,
          p3
        )
        adapterFor(state)
          .placeBid(defaultLobbyId, p3)
          .map: res =>
            val bid = res.value.get
            bid.validateBid(Round.start, priorBids, players.size) shouldBe Right(())

    "in Playing phase" should:
      "recommend only cards legal for the current table" in:
        val table = Table.empty + (p1 plays (Four of Blue))
        val sb = Scoreboard.empty.addScore(p1, 1, 30, 1).addScore(p3, 1, -20, 0)
        val state = GameState.Playing(
          baseCore.copy(scoreboard = sb),
          Bids.empty + (p1 place 1) + (p2 place 1) + (p3 place 0),
          table,
          p2,
          Tricks.empty
        )
        adapterFor(state)
          .bestCard(defaultLobbyId, p2)
          .map: res =>
            sampleHand.legalCards(table) should contain(res.value.get)
