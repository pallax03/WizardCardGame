package io.github.pallax03.wizard.engine.ports

import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.Future

import io.github.pallax03.wizard.engine.lobby.{BotsDifficulty, LobbyId}
import io.github.pallax03.wizard.engine.model.basic.PlayerId
import io.github.pallax03.wizard.engine.model.basic.bidding.Bid
import io.github.pallax03.wizard.engine.model.basic.cards.Card
import io.github.pallax03.wizard.engine.model.core.state.{
  GameState,
  PlayerCoreState,
  PlayerGameState
}
import io.github.pallax03.wizard.engine.model.core.{
  AbortedGameException,
  GameException,
  RecoveredGameException
}
import io.github.pallax03.wizard.engine.model.rules.BiddingRules.*
import io.github.pallax03.wizard.engine.model.rules.TableRules.legalCards

/** Failure modes encountered during AI decision inference. */
enum AIError:
  /** The requested action cannot be evaluated because the game is in an unexpected phase. */
  case InvalidPhase(actualGameState: PlayerGameState)

  /** Target game session was not found in the game engine. */
  case GameNotFound

  /** The AI reasoning engine could not produce a valid move recommendation. */
  case NoHintFound

/**
 * Service port for AI decision-making and bot strategy evaluation.
 *
 * Employs a template pattern: queries [[PlayerGameState]] through [[InboundPort]], verifies
 * that the game is in the appropriate phase, enforces domain safety invariants (Hook Rule
 * compliance via `adjustBid`, single-legal-card short-circuit, and move legality filtering),
 * and delegates strategic inference to concrete engine implementations.
 */
trait AIPort(val inboundPort: InboundPort):

  private def onRunningPhase[T](lobbyId: LobbyId)(playerId: PlayerId)(
      phaseLogic: PartialFunction[PlayerGameState, T]
  ): Future[Either[AIError, T]] =
    inboundPort
      .getState(lobbyId, playerId)
      .map:
        case Some(state) =>
          phaseLogic
            .andThen(Right(_))
            .applyOrElse(
              state,
              _ => Left(AIError.InvalidPhase(state))
            )
        case None => Left(AIError.GameNotFound)
      .recover:
        case _: GameException | _: AbortedGameException | _: RecoveredGameException =>
          Left(AIError.NoHintFound)

  protected def chooseTrump(
      state: GameState.ChoosingTrump[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Card.Color]

  protected def computeBid(
      state: GameState.Bidding[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Bid]

  protected def adjustBid(
      state: GameState.Bidding[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty,
      rejectedBid: Bid
  ): Option[Bid] = None

  protected def computeCard(
      state: GameState.Playing[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Card]

  /**
   * Evaluates the optimal trump color when a Wizard card is revealed as the trump at round start.
   *
   * @param playerId dealer responsible for selecting the trump color.
   */
  final def resolvedTrumpColor(
      lobbyId: LobbyId,
      playerId: PlayerId,
      difficulty: BotsDifficulty = BotsDifficulty.Impossible
  ): Future[Either[AIError, Option[Card.Color]]] =
    onRunningPhase(lobbyId)(playerId):
      case state: GameState.ChoosingTrump[PlayerCoreState] =>
        chooseTrump(state, playerId, difficulty)

  /** Evaluates the optimal rule-compliant bid for the current round. */
  final def placeBid(
      lobbyId: LobbyId,
      playerId: PlayerId,
      difficulty: BotsDifficulty = BotsDifficulty.Impossible
  ): Future[Either[AIError, Option[Bid]]] =
    onRunningPhase(lobbyId)(playerId):
      case state: GameState.Bidding[PlayerCoreState] =>
        val round = state.core.round
        val playersCount = state.core.playersIds.size
        computeBid(state, playerId, difficulty).flatMap: bid =>
          bid.validateBid(round, state.bids, playersCount) match
            case Right(_) => Some(bid)
            case Left(_) =>
              adjustBid(state, playerId, difficulty, bid)
                .filter(_.validateBid(round, state.bids, playersCount).isRight)

  /** Selects the optimal legal card to play given current table plays, trick history, and trump suit. */
  final def bestCard(
      lobbyId: LobbyId,
      playerId: PlayerId,
      difficulty: BotsDifficulty = BotsDifficulty.Impossible
  ): Future[Either[AIError, Option[Card]]] =
    onRunningPhase(lobbyId)(playerId):
      case state: GameState.Playing[PlayerCoreState] =>
        val legal = state.core.hand.legalCards(state.table)
        if legal.size == 1 then legal.headOption
        else computeCard(state, playerId, difficulty).filter(legal.contains)
