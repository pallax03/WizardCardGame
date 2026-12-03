package io.github.pallax03.wizard.benchmarks.arena.runner

import java.util.concurrent.Executors

import scala.collection.mutable
import scala.concurrent.duration.*
import scala.concurrent.{Await, ExecutionContext, Future}
import scala.util.Random

import io.github.pallax03.wizard.application.ports.inbound.GameQueryPort
import io.github.pallax03.wizard.benchmarks.arena.metrics.*
import io.github.pallax03.wizard.benchmarks.arena.metrics.MetricsModels.{
  SeatMatchResult,
  TournamentReport
}
import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.domain.model.basic.bidding.Bid
import io.github.pallax03.wizard.domain.model.basic.cards.Deck
import io.github.pallax03.wizard.domain.model.basic.gameplay.{Round, next}
import io.github.pallax03.wizard.domain.model.basic.{PlayerId, Scoreboard}
import io.github.pallax03.wizard.domain.model.core.GameEngine
import io.github.pallax03.wizard.domain.model.core.state.{
  PlayerGameState,
  ServerCoreState,
  ServerGameState
}
import io.github.pallax03.wizard.domain.model.events.{ActionEvent, InvitationEvent, ProgressEvent}
import io.github.pallax03.wizard.domain.model.rules.RoundManager.*

object BotSelfPlayArena:

  private final case class RoundOutcome(
      scoreboard: Scoreboard,
      bids: Map[PlayerId, Bid],
      tricks: Map[PlayerId, Int]
  )

  extension (seats: List[ArenaSeat])
    def play(deals: Int, seed: Long = 42L)(using ExecutionContext): TournamentReport =
      MetricsAggregator.aggregateReport(runDuplicateDeals(seats, deals, seed))

  private def runDuplicateDeals(
      seats: List[ArenaSeat],
      deals: Int,
      seed: Long
  )(using ExecutionContext): Seq[SeatMatchResult] =
    val totalRounds = getMaxRound(seats.size)
    val rng = new Random(seed)
    val dealDecks = (0 until deals).map(d => d -> IndexedSeq.fill(totalRounds)(Deck.create(rng)))

    val runSingleDeal: ((Int, IndexedSeq[Deck])) => Seq[SeatMatchResult] = (dealId, decks) =>
      seats.indices.flatMap: rot =>
        val rotatedSeats = seats.drop(rot) ++ seats.take(rot)
        playMatch(rotatedSeats, decks, dealId)

    if deals <= 1 then dealDecks.flatMap(runSingleDeal)
    else
      val workers = math.min(deals, math.max(1, Runtime.getRuntime.availableProcessors() - 1))
      val pool = Executors.newFixedThreadPool(workers)
      val poolEc = ExecutionContext.fromExecutorService(pool)
      try
        val tasks = dealDecks.map(d => Future(runSingleDeal(d))(using poolEc))
        Await.result(Future.sequence(tasks), Duration.Inf).flatten
      finally pool.shutdown()

  private def playMatch(
      seats: List[ArenaSeat],
      decks: IndexedSeq[Deck],
      dealId: Int
  )(using ec: ExecutionContext): List[SeatMatchResult] =
    require(seats.size >= 3 && seats.size <= 6, s"Wizard requires 3-6 players, got ${seats.size}")
    val totalRounds = getMaxRound(seats.size)

    @volatile var currentState: Option[ServerGameState] = None
    val gameQuery: GameQueryPort = (_, pid) =>
      Future.successful(currentState.map(PlayerGameState.from(_, pid)))
    val playerIds = (1 to seats.size).map(PlayerId.apply).toList
    val instances = playerIds.zip(seats.map(_.instantiate(gameQuery, ec))).toMap

    val latencies = playerIds.map(_ -> mutable.ArrayBuffer.empty[Long]).toMap
    val exactBids = mutable.Map.from(playerIds.map(_ -> 0))
    val bidAbsErrors = mutable.Map.from(playerIds.map(_ -> 0))
    val bidBiases = mutable.Map.from(playerIds.map(_ -> 0))

    var core = ServerCoreState.initialize(playerIds, Round.start)
    var currentRound = Round.start
    var lastScoreboard = Scoreboard.empty

    for roundIdx <- 1 to totalRounds do
      val (newCore, initialState) =
        currentRound.initialize(decks(roundIdx - 1)).run(core.copy(round = currentRound)).value

      val outcome = stepRound(
        state = initialState,
        invitationOpt = initialState.pendingInvitation(newCore.dealerId),
        setState = s => currentState = Some(s),
        instances = instances,
        latencies = latencies,
        roundIdx = roundIdx
      )

      lastScoreboard = outcome.scoreboard
      playerIds.foreach: pid =>
        val diff = outcome.bids(pid) - outcome.tricks(pid)
        if diff == 0 then exactBids(pid) += 1
        bidAbsErrors(pid) += math.abs(diff)
        bidBiases(pid) += diff

      core = newCore.copy(scoreboard = lastScoreboard)
      currentRound = currentRound.next

    val finalScores =
      playerIds.map(pid => pid -> lastScoreboard.getStatsForRound(core.round, pid)._1).toMap
    val maxScore = finalScores.values.max
    val winnerCount = finalScores.values.count(_ == maxScore)

    playerIds
      .zip(seats)
      .map: (pid, seat) =>
        val score = finalScores(pid)
        val inst = instances(pid)
        SeatMatchResult(
          name = seat.name,
          score = score,
          winShare = if score == maxScore then 1.0 / winnerCount else 0.0,
          exactBids = exactBids(pid),
          totalRounds = totalRounds,
          bidAbsErrorSum = bidAbsErrors(pid),
          bidBiasSum = bidBiases(pid),
          aiDecisions = inst.decisions(),
          aiFallbacks = inst.fallbacks(),
          latenciesNanos = latencies(pid).toVector,
          dealId = dealId
        )

  @scala.annotation.tailrec
  private def stepRound(
      state: ServerGameState,
      invitationOpt: Option[InvitationEvent],
      setState: ServerGameState => Unit,
      instances: Map[PlayerId, SeatInstance],
      latencies: Map[PlayerId, mutable.ArrayBuffer[Long]],
      roundIdx: Int,
      bids: Map[PlayerId, Bid] = Map.empty,
      tricks: Map[PlayerId, Int] = Map.empty.withDefaultValue(0)
  )(using ExecutionContext): RoundOutcome =
    val inv = invitationOpt.getOrElse(
      throw new AssertionError(s"Missing invitation in round $roundIdx for state $state")
    )
    setState(state)

    val pid = inv.destinationId
    val startNs = System.nanoTime()
    val action = Await.result(
      instances(pid).resolveInvitation(LobbyId("arena"), inv),
      60.seconds
    )
    (latencies(pid).addOne(System.nanoTime() - startNs): Unit)

    val flow = GameEngine
      .processAction(state, action)
      .fold(
        err => throw new AssertionError(s"Illegal bot action $action in round $roundIdx: $err"),
        identity
      )

    val nextBids = flow.events
      .collectFirst { case ActionEvent.BidPlaced(p, b) => bids.updated(p, b) }
      .getOrElse(bids)
    val nextTricks = flow.events
      .collectFirst { case ProgressEvent.TrickWon(w, _, _) => tricks.updated(w, tricks(w) + 1) }
      .getOrElse(tricks)

    flow.events.collectFirst { case ProgressEvent.RoundScored(_, sb) => sb } match
      case Some(sb) => RoundOutcome(sb, nextBids, nextTricks)
      case None =>
        val nextInv = flow.events.collectFirst { case i: InvitationEvent => i }
        stepRound(
          flow.state,
          nextInv,
          setState,
          instances,
          latencies,
          roundIdx,
          nextBids,
          nextTricks
        )

export BotSelfPlayArena.*
