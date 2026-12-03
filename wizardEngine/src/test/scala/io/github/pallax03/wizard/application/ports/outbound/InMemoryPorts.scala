package io.github.pallax03.wizard.application.ports.outbound

import scala.collection.mutable
import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.Future

import io.github.pallax03.wizard.application.ports.inbound.GameEnginePort
import io.github.pallax03.wizard.domain.lobby.*
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.basic.bidding.Bid
import io.github.pallax03.wizard.domain.model.basic.cards.Card
import io.github.pallax03.wizard.domain.model.core.state.{
  GameState,
  PlayerCoreState,
  PlayerGameState,
  ServerGameState
}
import io.github.pallax03.wizard.domain.model.core.{GameAction, GameActionError}
import io.github.pallax03.wizard.domain.model.events.{InvitationEvent, WizardEvent}

/** In-memory [[LobbyStatePort]] test double backed by real [[Lobby]] domain transitions. */
class InMemoryLobbyStatePort(initial: Lobby*) extends LobbyStatePort:
  private val lobbies = mutable.Map.from(initial.map(l => l.uuid -> l))
  private val _emittedEvents = mutable.ListBuffer.empty[SystemEvent]

  def emittedEvents: List[SystemEvent] = _emittedEvents.toList
  def currentLobby(lobbyId: LobbyId): Option[Lobby] = lobbies.get(lobbyId)

  override def getLobby(lobbyId: LobbyId): Future[Either[LobbyError, Lobby]] =
    Future.successful(lobbies.get(lobbyId).toRight(LobbyError.LobbyNotFound))

  override def getAuthLobby(
      lobbyId: LobbyId,
      secret: String
  ): Future[Either[LobbyError, (Player, Lobby)]] =
    Future.successful(
      lobbies
        .get(lobbyId)
        .toRight(LobbyError.LobbyNotFound)
        .flatMap(lobby => lobby.authenticate(secret).map(_ -> lobby))
    )

  override def upsertLobby[A](lobbyId: LobbyId)(
      f: Option[Lobby] => Either[LobbyError, (A, Lobby, Option[SystemEvent])]
  ): Future[Either[LobbyError, A]] =
    Future.successful:
      val existing = lobbies.get(lobbyId)
      f(existing).map: (res, updated, optEvent) =>
        if !existing.contains(updated) then
          lobbies.update(lobbyId, updated)
          optEvent.foreach(_emittedEvents.addOne)
        res

  override def deleteLobby(lobbyId: LobbyId): Future[Either[LobbyError, Unit]] =
    Future.successful:
      lobbies.remove(lobbyId)
      Right(())

  override def publishSystemEvent(lobbyId: LobbyId, event: SystemEvent): Future[Unit] =
    _emittedEvents.addOne(event)
    Future.unit

/** In-memory [[GameEnginePort]] test double recording invocations and returning configured responses. */
class StubInboundPort(
    stateHandler: (LobbyId, PlayerId) => Future[Option[PlayerGameState]] = (_, _) =>
      Future.successful(None),
    actionResult: Future[Either[GameActionError, Unit]] = Future.successful(Right(()))
) extends GameEnginePort:
  private val _startedGames = mutable.ListBuffer.empty[(LobbyId, List[PlayerId], GameConfiguration)]
  private val _resumedGames = mutable.ListBuffer.empty[LobbyId]
  private val _deletedGames = mutable.ListBuffer.empty[LobbyId]
  private val _submittedActions = mutable.ListBuffer.empty[(LobbyId, GameAction)]
  private val _forcedFallbacks = mutable.ListBuffer.empty[(LobbyId, PlayerId)]

  def startedGames: List[(LobbyId, List[PlayerId], GameConfiguration)] = _startedGames.toList
  def resumedGames: List[LobbyId] = _resumedGames.toList
  def deletedGames: List[LobbyId] = _deletedGames.toList
  def submittedActions: List[(LobbyId, GameAction)] = _submittedActions.toList
  def forcedFallbacks: List[(LobbyId, PlayerId)] = _forcedFallbacks.toList

  override def getState(lobbyId: LobbyId, playerId: PlayerId): Future[Option[PlayerGameState]] =
    stateHandler(lobbyId, playerId)

  override def startGame(
      lobbyId: LobbyId,
      players: List[PlayerId],
      config: GameConfiguration
  ): Future[Unit] =
    _startedGames.addOne((lobbyId, players, config))
    Future.unit

  override def resumeGame(lobbyId: LobbyId): Future[Unit] =
    _resumedGames.addOne(lobbyId)
    Future.unit

  override def deleteGame(lobbyId: LobbyId): Future[Unit] =
    _deletedGames.addOne(lobbyId)
    Future.unit

  override def submitAction(
      lobbyId: LobbyId,
      action: GameAction
  ): Future[Either[GameActionError, Unit]] =
    _submittedActions.addOne((lobbyId, action))
    actionResult

  override def forceFallbackAction(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    _forcedFallbacks.addOne((lobbyId, playerId))
    Future.unit

object StubInboundPort:
  def returning(state: PlayerGameState): StubInboundPort =
    StubInboundPort(stateHandler = (_, _) => Future.successful(Some(state)))

  def failing(error: Throwable): StubInboundPort =
    StubInboundPort(stateHandler = (_, _) => Future.failed(error))

/** In-memory [[GameEnginePort]] backed by a mutable [[ServerGameState]] enforcing Fog of War. */
class InMemoryInboundPort extends GameEnginePort:
  @volatile private var currentState: Option[ServerGameState] = None

  def update(state: ServerGameState): Unit = currentState = Some(state)

  override def getState(lobbyId: LobbyId, playerId: PlayerId): Future[Option[PlayerGameState]] =
    Future.successful(currentState.map(PlayerGameState.from(_, playerId)))

  override def startGame(
      lobbyId: LobbyId,
      players: List[PlayerId],
      config: GameConfiguration
  ): Future[Unit] = Future.unit

  override def resumeGame(lobbyId: LobbyId): Future[Unit] = Future.unit
  override def deleteGame(lobbyId: LobbyId): Future[Unit] = Future.unit

  override def submitAction(
      lobbyId: LobbyId,
      action: GameAction
  ): Future[Either[GameActionError, Unit]] = Future.successful(Right(()))

  override def forceFallbackAction(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    Future.unit

/** In-memory [[AIPort]] test double returning fixed hints for each matching game phase. */
class StubAIPort(
    trump: Option[Card.Color] = None,
    bid: Option[Bid] = None,
    adjustedBid: Option[Bid] = None,
    card: Option[Card] = None
) extends AIPort:
  override def chooseTrump(
      state: GameState.ChoosingTrump[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Card.Color] = trump

  override def computeBid(
      state: GameState.Bidding[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Bid] = bid

  override def adjustBid(
      state: GameState.Bidding[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty,
      rejectedBid: Bid
  ): Option[Bid] = adjustedBid

  override def computeCard(
      state: GameState.Playing[PlayerCoreState],
      playerId: PlayerId,
      difficulty: BotsDifficulty
  ): Option[Card] = card

/** In-memory [[PubSubPort]] test double recording published messages and supporting local subscriptions. */
class InMemoryPubSubPort extends PubSubPort:
  private val _published = mutable.ListBuffer.empty[(String, String)]
  private val _publishedGameEvents = mutable.ListBuffer.empty[(LobbyId, WizardEvent)]
  private val _publishedPresences = mutable.ListBuffer.empty[LobbyId]
  private val _publishedChats = mutable.ListBuffer.empty[(LobbyId, ChatMessage)]
  private val subscribers = mutable.Map.empty[String, mutable.ListBuffer[String => Unit]]

  def published: List[(String, String)] = _published.toList
  def publishedGameEvents: List[(LobbyId, WizardEvent)] = _publishedGameEvents.toList
  def publishedPresences: List[LobbyId] = _publishedPresences.toList
  def publishedChats: List[(LobbyId, ChatMessage)] = _publishedChats.toList

  override def publish(channel: String, jsonMessage: String): Future[Unit] =
    _published.addOne((channel, jsonMessage))
    subscribers.get(channel).foreach(_.foreach(_(jsonMessage)))
    Future.unit

  override def publishGameEvent(lobbyId: LobbyId, event: WizardEvent): Future[Unit] =
    _publishedGameEvents.addOne((lobbyId, event))
    Future.unit

  override def publishPresence(lobbyId: LobbyId): Future[Unit] =
    _publishedPresences.addOne(lobbyId)
    Future.unit

  override def publishChat(lobbyId: LobbyId, msg: ChatMessage): Future[Unit] =
    _publishedChats.addOne((lobbyId, msg))
    Future.unit

  override def subscribe(channel: String, onMessage: String => Unit): Future[Subscription] =
    val list = subscribers.getOrElseUpdate(channel, mutable.ListBuffer.empty)
    list.addOne(onMessage)
    Future.successful: () =>
      list -= onMessage
      Future.unit

  override def subscribePlayer(
      lobbyId: LobbyId,
      playerId: PlayerId,
      onMessage: String => Unit
  )(using scala.concurrent.ExecutionContext): Future[Subscription] =
    for
      s1 <- subscribe(s"channel:${lobbyId.toString}", onMessage)
      s2 <- subscribe(s"channel:${lobbyId.toString}:${playerId.toInt}", onMessage)
    yield () =>
      for
        _ <- s1.cancel()
        _ <- s2.cancel()
      yield ()

/** In-memory [[TurnTimerPort]] test double recording armed and cleared timers. */
class InMemoryTurnTimerPort extends TurnTimerPort:
  var expirationEventsEnabled: Boolean = false
  private val _armedTurnTimers = mutable.ListBuffer.empty[(LobbyId, PlayerId, Int)]
  private val _clearedTurnTimers = mutable.ListBuffer.empty[(LobbyId, PlayerId)]
  private val _armedDisconnectTimers = mutable.ListBuffer.empty[(LobbyId, Int)]
  private val _clearedDisconnectTimers = mutable.ListBuffer.empty[LobbyId]
  private val _notifiedTurns = mutable.ListBuffer.empty[(LobbyId, PlayerId)]

  def armedTurnTimers: List[(LobbyId, PlayerId, Int)] = _armedTurnTimers.toList
  def clearedTurnTimers: List[(LobbyId, PlayerId)] = _clearedTurnTimers.toList
  def armedDisconnectTimers: List[(LobbyId, Int)] = _armedDisconnectTimers.toList
  def clearedDisconnectTimers: List[LobbyId] = _clearedDisconnectTimers.toList
  def notifiedTurns: List[(LobbyId, PlayerId)] = _notifiedTurns.toList

  override def enableExpirationEvents(): Future[Unit] =
    expirationEventsEnabled = true
    Future.unit

  override def armTurnTimer(lobbyId: LobbyId, playerId: PlayerId, ttlSeconds: Int): Future[Unit] =
    _armedTurnTimers.addOne((lobbyId, playerId, ttlSeconds))
    Future.unit

  override def clearTurnTimer(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    _clearedTurnTimers.addOne((lobbyId, playerId))
    Future.unit

  override def armDisconnectTimer(lobbyId: LobbyId, ttlSeconds: Int): Future[Unit] =
    _armedDisconnectTimers.addOne((lobbyId, ttlSeconds))
    Future.unit

  override def clearDisconnectTimer(lobbyId: LobbyId): Future[Unit] =
    _clearedDisconnectTimers.addOne(lobbyId)
    Future.unit

  override def notifyTurn(lobbyId: LobbyId, playerId: PlayerId): Future[Unit] =
    _notifiedTurns.addOne((lobbyId, playerId))
    Future.unit

  override def subscribeTurnEvents(onTurn: (LobbyId, PlayerId) => Unit): Future[Subscription] =
    Future.successful(() => Future.unit)

  override def subscribePresenceEvents(onPresence: LobbyId => Unit): Future[Subscription] =
    Future.successful(() => Future.unit)

  override def subscribeExpirations(
      onTurnTimeout: (LobbyId, PlayerId) => Unit,
      onDisconnectTimeout: LobbyId => Unit
  ): Future[Subscription] =
    Future.successful(() => Future.unit)

/** In-memory [[BotTaskQueuePort]] test double for [[BotManagerVerticleSpec]]. */
class InMemoryBotTaskQueuePort(
    polled: List[BotTaskEntry] = Nil,
    reclaimed: List[BotTaskEntry] = Nil
) extends BotTaskQueuePort:
  var initialized: Boolean = false
  private val _enqueuedTasks = mutable.ListBuffer.empty[(LobbyId, InvitationEvent)]
  private val _ackedIds = mutable.ListBuffer.empty[String]
  private val _pollCalls = mutable.ListBuffer.empty[Int]
  private val _reclaimCalls = mutable.ListBuffer.empty[(Long, Int)]

  def enqueuedTasks: List[(LobbyId, InvitationEvent)] = _enqueuedTasks.toList
  def ackedIds: List[String] = _ackedIds.toList
  def pollCalls: List[Int] = _pollCalls.toList
  def reclaimCalls: List[(Long, Int)] = _reclaimCalls.toList

  override def init(): Future[Unit] =
    initialized = true
    Future.unit

  override def enqueue(lobbyId: LobbyId, invitation: InvitationEvent): Future[Unit] =
    _enqueuedTasks.addOne((lobbyId, invitation))
    Future.unit

  override def poll(batchSize: Int): Future[List[BotTaskEntry]] =
    _pollCalls.addOne(batchSize)
    Future.successful(polled)

  override def reclaim(idleMs: Long, batchSize: Int): Future[List[BotTaskEntry]] =
    _reclaimCalls.addOne((idleMs, batchSize))
    Future.successful(reclaimed)

  override def ack(entryId: String): Future[Unit] =
    _ackedIds.addOne(entryId)
    Future.unit

/** In-memory [[GameEventPort]] test double recording published event batches. */
class InMemoryGameEventPort extends GameEventPort:
  val batches: mutable.ListBuffer[(LobbyId, List[WizardEvent])] = mutable.ListBuffer.empty
  def allEvents: List[WizardEvent] = batches.toList.flatMap(_._2)

  override def publish(lobbyId: LobbyId, events: WizardEvent*): Future[Unit] =
    batches.addOne((lobbyId, events.toList))
    Future.unit

/**
 * In-memory [[GameStateRepository]] test double supporting scripted CAS conflicts and
 * corrupted-state simulation.
 */
class InMemoryGameStateRepository(
    initialState: Option[ServerGameState] = None,
    initialCheckpoint: Option[ServerGameState] = None,
    corruptedOnGet: Option[Throwable] = None,
    corruptedCheckpointOnGet: Option[Throwable] = None,
    conflictReplacement: Option[ServerGameState] = None
) extends GameStateRepository:
  private val states = mutable.Map.empty[LobbyId, ServerGameState]
  private val checkpoints = mutable.Map.empty[LobbyId, ServerGameState]
  private var conflictPending = conflictReplacement.isDefined
  var getCalls: Int = 0
  var casAttempts: Int = 0

  initialState.foreach(s => states.update(defaultLobbyId, s))
  initialCheckpoint.foreach(s => checkpoints.update(defaultLobbyId, s))

  def currentState(lobbyId: LobbyId): Option[ServerGameState] = states.get(lobbyId)
  def currentCheckpoint(lobbyId: LobbyId): Option[ServerGameState] = checkpoints.get(lobbyId)

  override def get(lobbyId: LobbyId): Future[Option[ServerGameState]] =
    getCalls += 1
    corruptedOnGet.fold(Future.successful(states.get(lobbyId)))(Future.failed)

  override def save(lobbyId: LobbyId, state: ServerGameState): Future[Unit] =
    states.update(lobbyId, state)
    Future.unit

  override def delete(lobbyId: LobbyId): Future[Unit] =
    states.remove(lobbyId)
    Future.unit

  override def updateWithCas[A](
      lobbyId: LobbyId,
      onMissing: => Future[A],
      onExhausted: => Future[A]
  )(
      transform: ServerGameState => Future[Either[A, (ServerGameState, A, () => Future[Unit])]]
  ): Future[A] =
    get(lobbyId).flatMap:
      case None => onMissing
      case Some(state) =>
        transform(state).flatMap:
          case Left(a) => Future.successful(a)
          case Right((next, a, onCommit)) =>
            casAttempts += 1
            if conflictPending then
              conflictPending = false
              conflictReplacement.foreach(states.update(lobbyId, _))
              updateWithCas(lobbyId, onMissing, onExhausted)(transform)
            else
              states.update(lobbyId, next)
              onCommit().map(_ => a)

  override def getCheckpoint(lobbyId: LobbyId): Future[Option[ServerGameState]] =
    corruptedCheckpointOnGet.fold(Future.successful(checkpoints.get(lobbyId)))(Future.failed)

  override def saveCheckpoint(lobbyId: LobbyId, state: ServerGameState): Future[Unit] =
    checkpoints.update(lobbyId, state)
    Future.unit

  override def deleteCheckpoint(lobbyId: LobbyId): Future[Unit] =
    checkpoints.remove(lobbyId)
    Future.unit
