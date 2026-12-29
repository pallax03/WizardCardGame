package io.github.pallax03.wizard.e2e

import java.net.ServerSocket
import java.util.concurrent.TimeUnit

import scala.collection.mutable
import scala.concurrent.duration.*
import scala.concurrent.{Await, ExecutionContext, Future, Promise}
import scala.util.{Try, Using}

import io.vertx.core.Vertx
import io.vertx.core.http.WebSocketClient
import io.vertx.redis.client.{Command, ProtocolVersion, Redis, RedisOptions, Request}

import io.github.pallax03.wizard.adapters.inbound.bot.BotManagerVerticle
import io.github.pallax03.wizard.adapters.inbound.http.routes.{
  AIRoutes,
  ActionRoutes,
  ApiDocsRoutes,
  LobbyRoutes
}
import io.github.pallax03.wizard.adapters.inbound.http.{
  ApiSupport,
  AuthLobbyPlayer,
  HttpServerVerticle,
  JoinLobbyRequest
}
import io.github.pallax03.wizard.adapters.inbound.timer.TurnTimerVerticle
import io.github.pallax03.wizard.adapters.inbound.ws.{VertxWebSocketsAdapter, WebSocketsVerticle}
import io.github.pallax03.wizard.adapters.outbound.prolog.WizardPrologAdapter
import io.github.pallax03.wizard.adapters.outbound.redis.*
import io.github.pallax03.wizard.application.services.*
import io.github.pallax03.wizard.domain.lobby.{BotsDifficulty, LobbyId, SystemEvent}
import io.github.pallax03.wizard.presentation.http.HttpCodecs.given
import io.github.pallax03.wizard.util.FutureSyntax.*

import org.testcontainers.containers.GenericContainer
import org.testcontainers.utility.DockerImageName

import org.scalatest.{BeforeAndAfterAll, EitherValues, Suite}

private final class E2ERedisContainer
    extends GenericContainer[E2ERedisContainer](DockerImageName.parse("redis:7-alpine"))

/**
 * Shared E2E composition root booting a full HTTP + WebSocket + Timer (+ optional BotManager)
 * Vert.x stack on ephemeral ports against an isolated `redis:7-alpine` Testcontainer.
 */
trait SystemE2ESuite extends BeforeAndAfterAll with EitherValues:
  self: Suite =>

  protected def enableBotWorker: Boolean = false

  private val container = E2ERedisContainer().withExposedPorts(6379)
  private val openSockets = mutable.ListBuffer.empty[E2EWsClient]
  private var _vertx: Vertx = compiletime.uninitialized
  private var _redisClient: Redis = compiletime.uninitialized
  private var _wsClient: WebSocketClient = compiletime.uninitialized
  private var _httpPort: Int = 0
  private var _wsPort: Int = 0
  private var _httpClient: E2EHttpClient = compiletime.uninitialized

  protected def httpClient: E2EHttpClient = _httpClient
  protected def httpPort: Int = _httpPort
  protected def wsPort: Int = _wsPort
  protected def wsClient: WebSocketClient = _wsClient
  protected def vertx: Vertx = _vertx
  protected def redisClient: Redis = _redisClient

  protected def createLobby(name: String)(using ExecutionContext): Future[AuthLobbyPlayer] =
    httpClient
      .postJson(ApiSupport.LobbiesBasePath, JoinLobbyRequest(name, difficulty = None))
      .map(res => res.bodyAs[AuthLobbyPlayer].value)

  protected def joinLobby(
      lobbyId: LobbyId,
      name: String,
      difficulty: Option[BotsDifficulty] = None
  )(using ExecutionContext): Future[AuthLobbyPlayer] =
    httpClient
      .postJson(ApiSupport.lobbyPath(lobbyId), JoinLobbyRequest(name, difficulty))
      .map(res => res.bodyAs[AuthLobbyPlayer].value)

  protected def connectWs(lobbyId: LobbyId, secret: String)(using
      ExecutionContext
  ): Future[E2EWsClient] =
    E2EWsClient
      .connect(_wsClient, _vertx, _wsPort, lobbyId, secret)
      .map: client =>
        openSockets.synchronized(openSockets.addOne(client))
        client

  protected def connectAndAwaitOnline(lobbyId: LobbyId, player: AuthLobbyPlayer)(using
      ExecutionContext
  ): Future[E2EWsClient] =
    for
      client <- connectWs(lobbyId, player.secret.get)
      _ <- client.awaitMessage(s"online(${player.playerId})"):
        case E2EWsFrame.System(ev) if ev == SystemEvent.online(player.playerId) => ev
    yield client

  protected def connectWsExpectingClose(lobbyId: LobbyId, secret: String)(using
      ExecutionContext
  ): Future[Short] =
    E2EWsClient.connectExpectingClose(_wsClient, _vertx, _wsPort, lobbyId, secret)

  protected def redisExists(key: String)(using ExecutionContext): Future[Boolean] =
    _redisClient.send(Request.cmd(Command.EXISTS).arg(key)).asScala.map(_.toLong > 0L)

  protected def delay(duration: FiniteDuration): Future[Unit] =
    val p = Promise[Unit]()
    _vertx.setTimer(duration.toMillis, _ => p.trySuccess(()))
    p.future

  private def findFreePort(): Int =
    Using.resource(new ServerSocket(0))(_.getLocalPort)

  override protected def beforeAll(): Unit =
    super.beforeAll()
    given ExecutionContext = ExecutionContext.global
    container.start()
    _vertx = Vertx.vertx()
    _wsClient = _vertx.createWebSocketClient()
    _httpPort = findFreePort()
    _wsPort = findFreePort()

    val options = RedisOptions()
      .setConnectionString(s"redis://${container.getHost}:${container.getMappedPort(6379)}")
      .setMaxPoolSize(16)
      .setPreferredProtocolVersion(ProtocolVersion.RESP2)
    _redisClient = Redis.createClient(_vertx, options)

    val pubSubPort = RedisPubSubAdapter(_redisClient)
    val lobbyStatePort = RedisLobbyStateAdapter(_redisClient)
    val botTaskQueuePort = RedisBotTaskQueueAdapter(_redisClient)
    val turnTimerPort = RedisTurnTimerAdapter(_redisClient, pubSubPort)
    val gameEvents =
      GameEventDispatcher(pubSubPort, lobbyStatePort, botTaskQueuePort, turnTimerPort)
    val gameStateRepo = RedisGameStateAdapter(_redisClient)
    val gameEngine = GameEngineService(gameStateRepo, gameEvents, turnTimerPort)
    val aiService = AIService(WizardPrologAdapter(), gameEngine)
    val lobbyService = LobbyService(lobbyStatePort, gameEngine)
    val turnTimerService = TurnTimerService(turnTimerPort, gameEngine, lobbyStatePort)
    val sessionService = PlayerSessionService(lobbyStatePort, pubSubPort, gameEngine)

    val domainEndpoints =
      LobbyRoutes(lobbyService).all ++
        ActionRoutes(lobbyStatePort, gameEngine).all ++
        AIRoutes(lobbyStatePort, aiService).all
    val httpVerticle =
      HttpServerVerticle(domainEndpoints ++ ApiDocsRoutes(domainEndpoints).all, _httpPort)
    val wsAdapter = VertxWebSocketsAdapter(_vertx, pubSubPort, sessionService)
    val wsVerticle = WebSocketsVerticle(wsAdapter, lobbyStatePort, _wsPort)

    val startup = for
      _ <- _vertx.deployVerticle(TurnTimerVerticle(turnTimerPort, turnTimerService)).asScala
      _ <- _vertx.deployVerticle(httpVerticle).asScala
      _ <- _vertx.deployVerticle(wsVerticle).asScala
      _ <-
        if enableBotWorker then
          val botTurnService =
            BotTurnService(
              aiService,
              lobbyStatePort,
              gameEngine,
              botTaskQueuePort,
              _ => Future.unit
            )
          botTaskQueuePort
            .init()
            .flatMap(_ => _vertx.deployVerticle(BotManagerVerticle(botTurnService)).asScala)
        else Future.unit
    yield ()

    Await.result(startup, 15.seconds)
    _httpClient = E2EHttpClient(s"http://localhost:$_httpPort")

  override protected def afterAll(): Unit =
    given ExecutionContext = ExecutionContext.global
    try
      val sockets = openSockets.synchronized(openSockets.toList)
      sockets.foreach(ws => Try(Await.result(ws.close(), 2.seconds)))
      if _wsClient != null then
        Try(_wsClient.close().toCompletionStage.toCompletableFuture.get(2, TimeUnit.SECONDS))
      if _redisClient != null then Try(_redisClient.close())
      if _vertx != null then Try(Await.result(_vertx.close().asScala, 5.seconds))
      Try(container.stop())
    finally super.afterAll()
