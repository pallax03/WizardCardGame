package io.github.pallax03.wizard.adapters.outbound.redis

import java.util.UUID
import java.util.concurrent.TimeoutException

import scala.collection.mutable
import scala.concurrent.duration.*
import scala.concurrent.{Await, ExecutionContext, Future, Promise}
import scala.util.Try

import io.vertx.core.Vertx
import io.vertx.redis.client.{Command, ProtocolVersion, Redis, RedisOptions, Request}

import io.github.pallax03.wizard.domain.lobby.LobbyId
import io.github.pallax03.wizard.util.FutureSyntax.*

import org.testcontainers.containers.GenericContainer
import org.testcontainers.utility.DockerImageName

import org.scalatest.{BeforeAndAfterAll, Suite}

private final class RedisContainer
    extends GenericContainer[RedisContainer](DockerImageName.parse("redis:7-alpine"))

/**
 * Shared Testcontainers fixture provisioning an isolated `redis:7-alpine` container
 * on a dynamically mapped host port for parallel-safe adapter integration tests.
 */
trait RedisContainerSuite extends BeforeAndAfterAll:
  self: Suite =>

  private val container = RedisContainer().withExposedPorts(6379)
  private val managedClients = mutable.ListBuffer.empty[Redis]
  private var _vertx: Vertx = compiletime.uninitialized
  private var _redisClient: Redis = compiletime.uninitialized

  protected def vertx: Vertx = _vertx
  protected def redisClient: Redis = _redisClient

  protected def redisHost: String = container.getHost
  protected def redisPort: Int = container.getMappedPort(6379)

  protected def freshLobbyId(): LobbyId = LobbyId(s"test-${UUID.randomUUID()}")

  protected def createRedisClient(poolSize: Int = 16): Redis =
    val options = RedisOptions()
      .setConnectionString(s"redis://$redisHost:$redisPort")
      .setMaxPoolSize(poolSize)
      .setPreferredProtocolVersion(ProtocolVersion.RESP2)
    val client = Redis.createClient(_vertx, options)
    managedClients.synchronized:
      val _ = managedClients.addOne(client)
    client

  protected def redisTtl(key: String)(using ExecutionContext): Future[Long] =
    redisClient.send(Request.cmd(Command.TTL).arg(key)).asScala.map(_.toLong)

  protected def redisExists(key: String)(using ExecutionContext): Future[Boolean] =
    redisClient.send(Request.cmd(Command.EXISTS).arg(key)).asScala.map(_.toLong > 0L)

  protected def delay(duration: FiniteDuration): Future[Unit] =
    val p = Promise[Unit]()
    _vertx.setTimer(duration.toMillis, _ => p.trySuccess(()))
    p.future

  protected def awaitPromise[A](
      promise: Promise[A],
      timeout: FiniteDuration = 5.seconds
  )(using ExecutionContext): Future[A] =
    val timerId = _vertx.setTimer(
      timeout.toMillis,
      _ =>
        promise.tryFailure(
          new TimeoutException(s"Timed out after $timeout waiting for Redis event")
        )
    )
    promise.future.andThen: _ =>
      _vertx.cancelTimer(timerId)

  override protected def beforeAll(): Unit =
    super.beforeAll()
    container.start()
    _vertx = Vertx.vertx()
    _redisClient = createRedisClient()

  override protected def afterAll(): Unit =
    try
      managedClients.synchronized(managedClients.toList).foreach(c => Try(c.close()))
      if _vertx != null then
        val _ = Try(Await.result(_vertx.close().asScala, 5.seconds))
      val _ = Try(container.stop())
    finally super.afterAll()
