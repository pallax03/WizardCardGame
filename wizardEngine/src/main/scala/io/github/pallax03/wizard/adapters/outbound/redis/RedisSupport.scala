package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.{ExecutionContext, Future}

import cats.syntax.all.*

import io.vertx.redis.client.{Command, Redis, Request}

import io.github.pallax03.wizard.util.FutureSyntax.*

/** Shared Redis key-value, Pub/Sub, and Compare-And-Swap (CAS) helpers. */
private[redis] object RedisSupport:

  private val DefaultTTL: String = "86400"
  val MaxRetries: Int = 5

  private val casScript: String =
    s"""
      |local current = redis.call('GET', KEYS[1])
      |if ARGV[1] == '' then
      |  if current then return 0 end
      |else
      |  if current ~= ARGV[1] then return 0 end
      |end
      |redis.call('SET', KEYS[1], ARGV[2], 'EX', $DefaultTTL)
      |return 1
      |""".stripMargin

  def get(redis: Redis, key: String)(using ExecutionContext): Future[Option[String]] =
    redis.send(Request.cmd(Command.GET).arg(key)).asScala.map(Option(_).map(_.toString))

  def setWithTTL(
      redis: Redis,
      key: String,
      value: String,
      ttl: String = DefaultTTL
  )(using ExecutionContext): Future[Unit] =
    redis.send(Request.cmd(Command.SET).arg(key).arg(value).arg("EX").arg(ttl)).asScala.void

  def del(redis: Redis, keys: String*)(using ExecutionContext): Future[Unit] =
    if keys.isEmpty then Future.unit
    else
      val req = keys.foldLeft(Request.cmd(Command.DEL))(_.arg(_))
      redis.send(req).asScala.void

  def publish(redis: Redis, channel: String, payload: String)(using
      ExecutionContext
  ): Future[Unit] =
    redis.send(Request.cmd(Command.PUBLISH).arg(channel).arg(payload)).asScala.void

  private def tryCas(
      redis: Redis,
      key: String,
      expected: String,
      value: String
  )(using ExecutionContext): Future[Boolean] =
    val req = Request
      .cmd(Command.EVAL)
      .arg(casScript)
      .arg("1")
      .arg(key)
      .arg(expected)
      .arg(value)
    redis.send(req).asScala.map(_.toBoolean)

  /** GET -> step -> CAS on raw value; skips write when unchanged, retries up to `attemptsLeft`. */
  def casLoop[A](
      redis: Redis,
      key: String,
      onExhausted: => Future[A],
      attemptsLeft: Int = MaxRetries
  )(
      step: Option[String] => Future[Either[A, (String, A, () => Future[Unit])]]
  )(using ExecutionContext): Future[A] =
    get(redis, key).flatMap: raw =>
      step(raw).flatMap:
        case Left(a)                                   => Future.successful(a)
        case Right((json, a, _)) if raw.contains(json) => Future.successful(a)
        case Right((json, a, onCommit)) =>
          tryCas(redis, key, raw.getOrElse(""), json).flatMap:
            case true => onCommit().map(_ => a)
            case false if attemptsLeft > 1 =>
              casLoop(redis, key, onExhausted, attemptsLeft - 1)(step)
            case false => onExhausted
