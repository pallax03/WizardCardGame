package io.github.pallax03.wizard

import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.{ExecutionContext, Future, Promise}

import io.vertx.core.{AbstractVerticle, Vertx}
import io.vertx.redis.client.{ProtocolVersion, Redis, RedisOptions}

import io.github.pallax03.wizard.adapters.inbound.bot.BotManagerVerticle
import io.github.pallax03.wizard.adapters.inbound.http.HttpServerVerticle
import io.github.pallax03.wizard.adapters.inbound.http.routes.*
import io.github.pallax03.wizard.adapters.inbound.timer.TurnTimerVerticle
import io.github.pallax03.wizard.adapters.inbound.ws.{VertxWebSocketsAdapter, WebSocketsVerticle}
import io.github.pallax03.wizard.adapters.outbound.prolog.WizardPrologAdapter
import io.github.pallax03.wizard.adapters.outbound.redis.*
import io.github.pallax03.wizard.application.ports.inbound.GameEnginePort
import io.github.pallax03.wizard.application.ports.outbound.*
import io.github.pallax03.wizard.application.services.{
  AIService,
  BotTurnService,
  GameEngineService,
  GameEventDispatcher,
  LobbyService,
  PlayerSessionService,
  TurnTimerService
}
import io.github.pallax03.wizard.util.FutureSyntax.*
import io.github.pallax03.wizard.util.WizardLogger

/**
 * Application entry point and hexagonal runtime assembler.
 *
 * Configures the Vert.x runtime and connects Redis-backed adapter implementations to domain ports.
 * The deployment profile is selected at startup via the `ROLE` environment variable:
 *  - `engine` (default): full game node hosting [[TurnTimerVerticle]] (keyspace-based turn timers),
 *    [[HttpServerVerticle]] (Tapir REST routes + Swagger UI in development), and [[WebSocketsVerticle]]
 *    (realtime client event streaming).
 *  - `bot_worker`: dedicated AI worker node hosting [[BotManagerVerticle]], which consumes turn execution
 *    tasks from Redis Streams without opening public HTTP/WebSocket listeners.
 *
 * Configured via environment variables:
 *  - `ROLE`: process profile (`engine` or `bot_worker`, defaults to `engine`).
 *  - `HTTP_PORT`: REST API server port (default: 5001).
 *  - `WS_PORT`: WebSocket server port (default: 5002).
 *  - `REDIS_HOST`: Redis instance hostname (default: `localhost`).
 *  - `REDIS_PORT`: Redis instance port (default: 6379).
 *  - `REDIS_PASSWORD`: optional Redis authentication credential.
 *  - `REDIS_POOL_SIZE`: Redis client connection pool capacity (default: 6).
 *  - `APP_ENV`: environment mode (`development` exposes Swagger documentation, `production` disables it).
 *  - `LOG_LEVEL`: logging threshold for `io.github.pallax03.wizard` (default: `INFO`).
 */
object Main:
  private val httpPort: Int = sys.env.getOrElse("HTTP_PORT", "5001").toInt
  private val wsPort: Int = sys.env.getOrElse("WS_PORT", "5002").toInt
  private val redisHost: String = sys.env.getOrElse("REDIS_HOST", "localhost")
  private val redisPort: Int = sys.env.getOrElse("REDIS_PORT", "6379").toInt
  private val redisPassword: Option[String] = sys.env.get("REDIS_PASSWORD")
  private val redisPoolSize: Int = sys.env.getOrElse("REDIS_POOL_SIZE", "6").toInt
  private val role: String = sys.env.getOrElse("ROLE", "engine").toLowerCase

  def main(args: Array[String]): Unit =
    val vertx = Vertx.vertx()

    val redisOptions = RedisOptions()
      .setConnectionString(s"redis://$redisHost:$redisPort")
      .setMaxPoolSize(redisPoolSize)
      .setPreferredProtocolVersion(ProtocolVersion.RESP2)

    redisPassword.foreach(redisOptions.setPassword)

    val redisClient = Redis.createClient(vertx, redisOptions)

    val pubSubPort: PubSubPort = RedisPubSubAdapter(redisClient)
    val lobbyStatePort: LobbyStatePort = RedisLobbyStateAdapter(redisClient)
    val botTaskQueuePort: BotTaskQueuePort = RedisBotTaskQueueAdapter(redisClient)
    val turnTimerPort: TurnTimerPort = RedisTurnTimerAdapter(redisClient, pubSubPort)
    val gameEvents: GameEventPort =
      GameEventDispatcher(pubSubPort, lobbyStatePort, botTaskQueuePort, turnTimerPort)
    val gameStateRepo: GameStateRepository = RedisGameStateAdapter(redisClient)
    val gameEngine: GameEnginePort = GameEngineService(gameStateRepo, gameEvents, turnTimerPort)
    val aiPort: AIPort = WizardPrologAdapter()
    val aiService = AIService(aiPort, gameEngine)

    role match
      case "bot_worker" =>
        WizardLogger.info(s"Starting as BOT WORKER (redis=$redisHost:$redisPort)")
        val scheduleDelay: Int => Future[Unit] = delayMs =>
          val p = Promise[Unit]()
          vertx.setTimer(delayMs.toLong, _ => p.success(()))
          p.future
        val botTurnService =
          BotTurnService(aiService, lobbyStatePort, gameEngine, botTaskQueuePort, scheduleDelay)
        deploy(vertx, BotManagerVerticle(botTurnService), "bot worker", 0)

      case _ =>
        WizardLogger.info(
          s"Starting as ENGINE (http=$httpPort, ws=$wsPort, redis=$redisHost:$redisPort)"
        )
        val turnTimerService = TurnTimerService(turnTimerPort, gameEngine, lobbyStatePort)
        deploy(
          vertx,
          TurnTimerVerticle(turnTimerPort, turnTimerService),
          "turn timer",
          0
        )
        runHTTPServer(vertx, gameEngine, lobbyStatePort, aiService)
        runWSServer(vertx, gameEngine, lobbyStatePort, pubSubPort)

  private def isProduction: Boolean =
    sys.env.getOrElse("APP_ENV", "development").toLowerCase == "production"

  private def runHTTPServer(
      vertx: Vertx,
      gameEngine: GameEnginePort,
      lobbyStatePort: LobbyStatePort,
      aiService: AIService
  )(using ec: ExecutionContext): Unit =
    val lobbyService = LobbyService(lobbyStatePort, gameEngine)
    val lobbyRoutes = LobbyRoutes(lobbyStatePort, lobbyService)
    val actionRoutes = ActionRoutes(lobbyStatePort, gameEngine)
    val aiRoutes = AIRoutes(lobbyStatePort, aiService)
    val domainEndpoints = lobbyRoutes.all ++ actionRoutes.all ++ aiRoutes.all

    val docsEndpoints =
      if !isProduction then ApiDocsRoutes(domainEndpoints).all
      else List.empty

    val allEndpoints = domainEndpoints ++ docsEndpoints
    deploy(vertx, HttpServerVerticle(allEndpoints, httpPort), "HTTP", httpPort)

  private def runWSServer(
      vertx: Vertx,
      gameEngine: GameEnginePort,
      lobbyStatePort: LobbyStatePort,
      pubSubPort: PubSubPort
  ): Unit =
    val sessionService = PlayerSessionService(lobbyStatePort, pubSubPort, gameEngine)
    val wsAdapter = VertxWebSocketsAdapter(vertx, pubSubPort, sessionService)
    deploy(vertx, WebSocketsVerticle(wsAdapter, lobbyStatePort, wsPort), "WebSocket", wsPort)

  private def deploy(vertx: Vertx, verticle: AbstractVerticle, name: String, port: Int): Unit =
    vertx
      .deployVerticle(verticle)
      .onDone: ar =>
        if ar.succeeded() then WizardLogger.info(s"[$name] deployed (port=$port)")
        else WizardLogger.error(s"[$name] Deploy FAILED: ${ar.cause().getMessage}", ar.cause())
