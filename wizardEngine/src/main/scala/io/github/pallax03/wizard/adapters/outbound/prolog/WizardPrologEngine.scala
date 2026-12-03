package io.github.pallax03.wizard.adapters.outbound.prolog

import io.github.pallax03.wizard.adapters.outbound.prolog.WizardTermMapper.*
import io.github.pallax03.wizard.domain.lobby.BotsDifficulty
import io.github.pallax03.wizard.domain.model.basic.bidding.{Bid, Trick}
import io.github.pallax03.wizard.domain.model.basic.cards.{Card, Hand}
import io.github.pallax03.wizard.domain.model.basic.gameplay.{Table, Trump}
import io.github.pallax03.wizard.domain.model.basic.{PlayerId, Scoreboard}
import io.github.pallax03.wizard.domain.model.core.state.{GameState, PlayerCoreState}
import io.github.pallax03.wizard.domain.model.rules.RoundManager.getMaxRound

import alice.tuprolog.{Term, Theory}

private[prolog] final case class PrologGameContext(
    roundNumber: Int,
    maxRounds: Int,
    turnOrder: List[PlayerId],
    myPid: PlayerId,
    scores: List[(PlayerId, Int)]
)

private[prolog] object PrologGameContext:
  def from(core: PlayerCoreState, playerId: PlayerId): PrologGameContext =
    val players = core.playersIds
    val scores = players.map: pid =>
      pid -> core.scoreboard(pid).maxByOption(_._1).map(_._2._1).getOrElse(0)
    PrologGameContext(
      roundNumber = core.round,
      maxRounds = getMaxRound(players.size),
      turnOrder = players,
      myPid = playerId,
      scores = scores
    )

private[prolog] final case class BidQuery(
    hand: Hand,
    trump: Trump,
    seatIndex: Int,
    bidsPlaced: Int,
    otherBidsSum: Int,
    oppBids: List[(PlayerId, Bid)] = Nil
)

private[prolog] object BidQuery:
  def from(state: GameState.Bidding[PlayerCoreState]): BidQuery =
    BidQuery(
      hand = state.core.hand,
      trump = state.core.trump,
      seatIndex = state.bids.size,
      bidsPlaced = state.bids.size,
      otherBidsSum = state.bids.total
    )

private[prolog] final case class PlayQuery(
    hand: Hand,
    tablePlays: List[(PlayerId, Card)],
    trickHistory: List[Table],
    trump: Trump,
    myBid: Bid,
    myTricks: Trick,
    remainingOpps: List[PlayerId],
    allOpps: List[OppSnapshot]
)

private[prolog] object PlayQuery:
  def from(state: GameState.Playing[PlayerCoreState], playerId: PlayerId): PlayQuery =
    val hand = state.core.hand
    val players = state.core.playersIds
    val tablePlays = state.table.playedCards.map(c => state.table.playerOf(c) -> c)
    val alreadyPlayedIds = tablePlays.map(_._1).toSet
    val remainingCount = (players.size - tablePlays.size - 1).max(0)

    val myIdx = players.indexOf(playerId)
    val rotated = players.drop(myIdx + 1) ++ players.take(myIdx)
    val remainingOpps = rotated.take(remainingCount)
    val handSize = hand.toList.size

    val allOpps = rotated.map: pid =>
      val oppBid = state.bids(pid)
      val oppTricks = state.tricksWon(pid)
      val cardsLeft = if alreadyPlayedIds.contains(pid) then (handSize - 1).max(0) else handSize
      val rel = estimateReliability(state.core.scoreboard, pid, oppBid, oppTricks, cardsLeft)
      OppSnapshot(pid, oppBid, oppTricks, cardsLeft, rel)

    PlayQuery(
      hand = hand,
      tablePlays = tablePlays,
      trickHistory = state.trickHistory,
      trump = state.core.trump,
      myBid = state.bids(playerId),
      myTricks = state.tricksWon(playerId),
      remainingOpps = remainingOpps,
      allOpps = allOpps
    )

  /**
   * Computes an opponent's reliability (25..95) directly from their historical round-by-round
   * bid accuracy in [[Scoreboard]], smoothed with a 2-round prior and penalized if already busted.
   */
  private def estimateReliability(
      scoreboard: Scoreboard,
      pid: PlayerId,
      currentBid: Bid,
      currentTricks: Trick,
      cardsLeft: Int
  ): Int =
    val history = scoreboard(pid).toList.sortBy(_._1)
    val (_, sumRoundScores) = history.foldLeft((0, 0)):
      case ((prevScore, acc), (_, (cumScore, _))) =>
        val delta = cumScore - prevScore
        val roundSignal =
          if delta > 0 then 105
          else
            val missTricks = (-delta) / 10
            if missTricks <= 1 then 45
            else if missTricks == 2 then 15
            else 0
        (cumScore, acc + roundSignal)

    val smoothed = (160 + sumRoundScores) / (2 + history.size)
    val bustedInRound = currentTricks > currentBid || (currentBid - currentTricks) > cardsLeft
    val adjusted = if bustedInRound then smoothed - 25 else smoothed
    adjusted.max(25).min(95)

/** Low-level Prolog integration engine delegating bot reasoning to the modular tuProlog knowledge base. */
class WizardPrologEngine(theory: Theory = WizardPrologEngine.defaultTheory):
  private val prologEngine = PrologEngine.buildEngine(theory)

  private def ctxTerm(ctx: PrologGameContext): String =
    gameCtxTerm(ctx.roundNumber, ctx.maxRounds, ctx.turnOrder, ctx.myPid, ctx.scores)

  private def bidTerm(q: BidQuery): String =
    bidStateTerm(q.hand.toList, q.trump, q.seatIndex, q.bidsPlaced, q.otherBidsSum, q.oppBids)

  /** Queries `choose_trump/5` for the given difficulty tier. */
  def chooseTrumpColor(
      difficulty: BotsDifficulty,
      hand: Hand,
      ctx: PrologGameContext,
      seed: Int
  ): Option[Card.Color] =
    val diffT = difficultyTerm(difficulty)
    val handT = cardsTerm(hand.toList)
    query(s"choose_trump($diffT, $handT, ${ctxTerm(ctx)}, $seed, TrumpColor)", "TrumpColor")
      .flatMap(term => Card.Color.values.find(colorTerm(_) == normalizeTerm(term)))

  /** Queries `place_bid/5` for the given difficulty tier. */
  def placeBid(
      difficulty: BotsDifficulty,
      bidQuery: BidQuery,
      ctx: PrologGameContext,
      seed: Int
  ): Option[Bid] =
    query(
      s"place_bid(${difficultyTerm(difficulty)}, ${bidTerm(bidQuery)}, ${ctxTerm(ctx)}, $seed, Bid)",
      "Bid"
    )
      .flatMap(term => normalizeTerm(term).toIntOption)

  /** Queries `adjust_bid/6` for Hook Rule recovery. */
  def adjustBid(
      difficulty: BotsDifficulty,
      bidQuery: BidQuery,
      ctx: PrologGameContext,
      rejectedBid: Bid,
      seed: Int
  ): Option[Bid] =
    query(
      s"adjust_bid(${difficultyTerm(difficulty)}, ${bidTerm(bidQuery)}, ${ctxTerm(ctx)}, $rejectedBid, $seed, FinalBid)",
      "FinalBid"
    )
      .flatMap(term => normalizeTerm(term).toIntOption)

  /** Queries `play_card/5` for the given difficulty tier. */
  def bestCard(
      difficulty: BotsDifficulty,
      playQuery: PlayQuery,
      ctx: PrologGameContext,
      seed: Int
  ): Option[Card] =
    val psT = playStateTerm(
      hand = playQuery.hand.toList,
      tablePlays = playQuery.tablePlays,
      trickHistory = playQuery.trickHistory,
      trump = playQuery.trump,
      myBid = playQuery.myBid,
      myTricks = playQuery.myTricks,
      remainingOpps = playQuery.remainingOpps,
      allOpps = playQuery.allOpps
    )
    query(
      s"play_card(${difficultyTerm(difficulty)}, $psT, ${ctxTerm(ctx)}, $seed, BestCard)",
      "BestCard"
    )
      .flatMap: term =>
        val normalized = normalizeTerm(term)
        playQuery.hand.toList.find(cardTerm(_) == normalized)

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
