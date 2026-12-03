package io.github.pallax03.wizard

import scala.concurrent.ExecutionContext
import scala.concurrent.ExecutionContext.Implicits.global

import io.vertx.core.Vertx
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
 * Configures the Vert.x runtime and wires Redis and Prolog adapters to application ports and services.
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
  private val isProduction: Boolean =
    sys.env.getOrElse("APP_ENV", "development").toLowerCase == "production"
  private val role: String = sys.env.getOrElse("ROLE", "engine").toLowerCase

  def main(args: Array[String]): Unit =
    val vertx = Vertx.vertx()
    val redisClient = createRedisClient(vertx)

    val _ = sys.addShutdownHook:
      redisClient.close()
      val _ = vertx.close()

    val pubSubPort: PubSubPort = RedisPubSubAdapter(redisClient)
    val lobbyStatePort: LobbyStatePort = RedisLobbyStateAdapter(redisClient)
    val botTaskQueuePort: BotTaskQueuePort = RedisBotTaskQueueAdapter(redisClient)
    val turnTimerPort: TurnTimerPort = RedisTurnTimerAdapter(redisClient, pubSubPort)
    val gameEvents: GameEventPort =
      GameEventDispatcher(pubSubPort, lobbyStatePort, botTaskQueuePort, turnTimerPort)
    val gameStateRepo: GameStateRepository = RedisGameStateAdapter(redisClient)
    val gameEngine: GameEnginePort = GameEngineService(gameStateRepo, gameEvents, turnTimerPort)
    val aiService = AIService(WizardPrologAdapter(), gameEngine)

    role match
      case "bot_worker" =>
        WizardLogger.info(s"Starting as BOT WORKER (redis=$redisHost:$redisPort)")
        val botTurnService =
          BotTurnService(aiService, lobbyStatePort, gameEngine, botTaskQueuePort, vertx.delay)
        vertx.deployOrFail(BotManagerVerticle(botTurnService), "bot worker")

      case "engine" =>
        WizardLogger.info(
          s"Starting as ENGINE (http=$httpPort, ws=$wsPort, redis=$redisHost:$redisPort)"
        )
        val turnTimerService = TurnTimerService(turnTimerPort, gameEngine, lobbyStatePort)
        vertx.deployOrFail(TurnTimerVerticle(turnTimerPort, turnTimerService), "turn timer")
        deployHttpServer(vertx, gameEngine, lobbyStatePort, aiService)
        deployWsServer(vertx, gameEngine, lobbyStatePort, pubSubPort)

      case unknown =>
        WizardLogger.error(s"Unknown ROLE '$unknown'. Expected 'engine' or 'bot_worker'.")
        redisClient.close()
        val _ = vertx.close()
        sys.exit(1)

  private def createRedisClient(vertx: Vertx): Redis =
    val options = RedisOptions()
      .setConnectionString(s"redis://$redisHost:$redisPort")
      .setMaxPoolSize(redisPoolSize)
      .setPreferredProtocolVersion(ProtocolVersion.RESP2)
    redisPassword.foreach(options.setPassword)
    Redis.createClient(vertx, options)

  private def deployHttpServer(
      vertx: Vertx,
      gameEngine: GameEnginePort,
      lobbyStatePort: LobbyStatePort,
      aiService: AIService
  )(using ExecutionContext): Unit =
    val lobbyService = LobbyService(lobbyStatePort, gameEngine)
    val domainEndpoints =
      LobbyRoutes(lobbyService).all ++
        ActionRoutes(lobbyStatePort, gameEngine).all ++
        AIRoutes(lobbyStatePort, aiService).all
    val allEndpoints =
      if isProduction then domainEndpoints
      else domainEndpoints ++ ApiDocsRoutes(domainEndpoints).all

    vertx.deployOrFail(HttpServerVerticle(allEndpoints, httpPort), "HTTP", Some(httpPort))

  private def deployWsServer(
      vertx: Vertx,
      gameEngine: GameEnginePort,
      lobbyStatePort: LobbyStatePort,
      pubSubPort: PubSubPort
  ): Unit =
    val sessionService = PlayerSessionService(lobbyStatePort, pubSubPort, gameEngine)
    val wsAdapter = VertxWebSocketsAdapter(vertx, pubSubPort, sessionService)
    vertx.deployOrFail(
      WebSocketsVerticle(wsAdapter, lobbyStatePort, wsPort),
      "WebSocket",
      Some(wsPort)
    )
