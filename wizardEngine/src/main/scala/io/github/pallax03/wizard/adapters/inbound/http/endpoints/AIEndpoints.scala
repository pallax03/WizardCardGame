package io.github.pallax03.wizard.adapters.inbound.http.endpoints

import io.github.pallax03.wizard.adapters.inbound.http.ApiSupport
import io.github.pallax03.wizard.domain.lobby.{LobbyError, LobbyId}
import io.github.pallax03.wizard.domain.model.basic.bidding.Bid
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.presentation.domain.model.basic.BiddingCodecs.given
import io.github.pallax03.wizard.presentation.domain.model.basic.CardCodecs.given

import sttp.tapir.*
import sttp.tapir.json.circe.*

/**
 * Declarative Tapir endpoint contracts for the AI Advisor subsystem.
 *
 * Exposes advisory endpoints enabling human players to request optimal game moves computed
 * by the underlying Prolog logic engine for each active phase:
 *  - Choosing trump color ([[bestTrump]])
 *  - Placing bids ([[bestBid]])
 *  - Selecting playable cards ([[bestCard]])
 *
 * All endpoints require Bearer token authentication matching an active player's secret in the lobby
 * and return typed domain representations or mapped [[LobbyError]] responses via [[ApiSupport.errorOutput]].
 */
object AIEndpoints:

  /** Shared base for all AI hint endpoints: typed lobby + Bearer token + hint prefix. */
  private val base =
    ApiSupport.secureLobbyEndpoint.get
      .in("hint")
      .tag("AI Hint")

  /** GET /{lobbyId}/hint/choose - best trump color. */
  val bestTrump: Endpoint[String, LobbyId, LobbyError, Card.Color, Any] =
    base
      .out(jsonBody[Card.Color])
      .summary("AI hint: best trump")
      .description("Returns the AI-suggested trump color for the dealer in ChoosingTrump phase.")
      .in("choose")

  /** GET /{lobbyId}/hint/bid - best bid. */
  val bestBid: Endpoint[String, LobbyId, LobbyError, Bid, Any] =
    base
      .out(jsonBody[Bid])
      .summary("AI hint: best bid")
      .description("Returns the AI-suggested bid for the current Bidding phase.")
      .in("bid")

  /** GET /{lobbyId}/hint/card - best card. */
  val bestCard: Endpoint[String, LobbyId, LobbyError, Card, Any] =
    base
      .out(jsonBody[Card])
      .summary("AI hint: best card")
      .description("Returns the AI-suggested card to play for the current Playing phase.")
      .in("card")
