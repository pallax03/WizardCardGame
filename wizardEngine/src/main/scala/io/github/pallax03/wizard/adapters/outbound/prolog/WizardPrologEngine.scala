package io.github.pallax03.wizard.adapters.outbound.prolog

import io.github.pallax03.wizard.adapters.outbound.prolog.PrologEngine
import io.github.pallax03.wizard.adapters.outbound.prolog.WizardTermMapper.*
import io.github.pallax03.wizard.domain.lobby.BotsDifficulty
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.basic.bidding.{Bid, Trick}
import io.github.pallax03.wizard.domain.model.basic.cards.{Card, Hand}
import io.github.pallax03.wizard.domain.model.basic.gameplay.{Table, Trump}

import alice.tuprolog.{Term, Theory}

/**
 * Low-level Prolog integration engine delegating bot reasoning to the modular tuProlog knowledge base.
 *
 * Supports both a single unified [[WizardPrologEngine.defaultTheory]] (all tiers loaded together)
 * and isolated per-difficulty engines via [[WizardPrologEngine.forDifficulty]] for concurrent bot pools.
 */
class WizardPrologEngine(theory: Theory = WizardPrologEngine.defaultTheory):
  private val prologEngine = PrologEngine.buildEngine(theory)

  /** Queries `choose_trump/5` for the given difficulty tier. */
  def chooseTrumpColor(
      difficulty: BotsDifficulty,
      hand: Hand,
      roundNumber: Int,
      maxRounds: Int,
      turnOrder: List[PlayerId],
      myPid: PlayerId,
      scores: List[(PlayerId, Int)],
      seed: Int
  ): Option[Card.Color] =
    val diffT = difficultyTerm(difficulty)
    val handT = cardsTerm(hand.toList)
    val ctxT = gameCtxTerm(roundNumber, maxRounds, turnOrder, myPid, scores)
    query(s"choose_trump($diffT, $handT, $ctxT, $seed, TrumpColor)", "TrumpColor")
      .flatMap(term => Card.Color.values.find(colorTerm(_) == normalizeTerm(term)))

  /** Queries `place_bid/5` for the given difficulty tier. */
  def placeBid(
      difficulty: BotsDifficulty,
      hand: Hand,
      trump: Trump,
      seatIndex: Int,
      bidsPlaced: Int,
      otherBidsSum: Int,
      oppBids: List[(PlayerId, Bid)],
      roundNumber: Int,
      maxRounds: Int,
      turnOrder: List[PlayerId],
      myPid: PlayerId,
      scores: List[(PlayerId, Int)],
      seed: Int
  ): Option[Bid] =
    val diffT = difficultyTerm(difficulty)
    val bsT = bidStateTerm(hand.toList, trump, seatIndex, bidsPlaced, otherBidsSum, oppBids)
    val ctxT = gameCtxTerm(roundNumber, maxRounds, turnOrder, myPid, scores)
    query(s"place_bid($diffT, $bsT, $ctxT, $seed, Bid)", "Bid")
      .flatMap(term => normalizeTerm(term).toIntOption)

  /** Queries `adjust_bid/6` for Hook Rule recovery. */
  def adjustBid(
      difficulty: BotsDifficulty,
      hand: Hand,
      trump: Trump,
      seatIndex: Int,
      bidsPlaced: Int,
      otherBidsSum: Int,
      oppBids: List[(PlayerId, Bid)],
      rejectedBid: Bid,
      roundNumber: Int,
      maxRounds: Int,
      turnOrder: List[PlayerId],
      myPid: PlayerId,
      scores: List[(PlayerId, Int)],
      seed: Int
  ): Option[Bid] =
    val bsT = bidStateTerm(hand.toList, trump, seatIndex, bidsPlaced, otherBidsSum, oppBids)
    val ctxT = gameCtxTerm(roundNumber, maxRounds, turnOrder, myPid, scores)
    query(
      s"adjust_bid(${difficultyTerm(difficulty)}, $bsT, $ctxT, $rejectedBid, $seed, FinalBid)",
      "FinalBid"
    )
      .flatMap(term => normalizeTerm(term).toIntOption)

  /** Queries `play_card/5` for the given difficulty tier. */
  def bestCard(
      difficulty: BotsDifficulty,
      hand: Hand,
      tablePlays: List[(PlayerId, Card)],
      trickHistory: List[Table],
      trump: Trump,
      myBid: Bid,
      myTricks: Trick,
      remainingOpps: List[PlayerId],
      allOpps: List[OppSnapshot],
      roundNumber: Int,
      maxRounds: Int,
      turnOrder: List[PlayerId],
      myPid: PlayerId,
      scores: List[(PlayerId, Int)],
      seed: Int
  ): Option[Card] =
    val psT = playStateTerm(
      hand = hand.toList,
      tablePlays = tablePlays,
      trickHistory = trickHistory,
      trump = trump,
      myBid = myBid,
      myTricks = myTricks,
      remainingOpps = remainingOpps,
      allOpps = allOpps
    )
    val ctxT = gameCtxTerm(roundNumber, maxRounds, turnOrder, myPid, scores)
    query(s"play_card(${difficultyTerm(difficulty)}, $psT, $ctxT, $seed, BestCard)", "BestCard")
      .flatMap: term =>
        val normalized = normalizeTerm(term)
        hand.toList.find(cardTerm(_) == normalized)

  /** Executes a synchronized Prolog query and extracts the requested variable binding. */
  private def query(goal: String, extractTerm: String): Option[Term] =
    prologEngine.synchronized:
      prologEngine(goal)
        .find(_.isSuccess)
        .flatMap(solution => PrologEngine.extractVars(solution).get(extractTerm))

  private def normalizeTerm(term: Term): String =
    term.toString.replace(" ", "").replace("'", "")

object WizardPrologEngine:
  private val coreResources: Seq[String] = Seq(
    "prolog/core/utils.pl",
    "prolog/core/domain.pl",
    "prolog/core/rules.pl",
    "prolog/core/belief.pl"
  )

  private val engineResources: Seq[String] = Seq(
    "prolog/engines/bidding_ev.pl",
    "prolog/engines/tree_search.pl"
  )

  private val theoryResources: Seq[String] =
    coreResources ++ engineResources ++ Seq(
      "prolog/tiers/tier_dumb.pl",
      "prolog/tiers/tier_hard.pl",
      "prolog/tiers/tier_impossible.pl",
      "prolog/api.pl"
    )

  lazy val defaultTheory: Theory = PrologEngine.loadFromResources(theoryResources)
