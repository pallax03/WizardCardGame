package io.github.pallax03.wizard.adapters.outbound.redis

import scala.concurrent.{ExecutionContext, Future}

import io.vertx.redis.client.{Command, Redis, Request}

import io.github.pallax03.wizard.adapters.outbound.redis.RedisUtil
import io.github.pallax03.wizard.util.FutureSyntax.*

/** Redis Lua scripts and shared Compare-And-Swap (CAS) execution helper. */
private[redis] object RedisCasScripts:

  val MaxRetries: Int = 5

  /**
   * CAS Lua script for optimistic concurrency control on raw serialized state.
   *
   * Expected `""` means create only if key absent; otherwise raw value equality.
   */
  private val casScript: String =
    s"""
      |local current = redis.call('GET', KEYS[1])
      |if ARGV[1] == '' then
      |  if current then return 0 end
      |else
      |  if current ~= ARGV[1] then return 0 end
      |end
      |redis.call('SET', KEYS[1], ARGV[2], 'EX', ${RedisUtil.DEFAULT_TTL})
      |return 1
      |""".stripMargin

  /** Executes a single-key Redis CAS Lua script (`1` on match, `0` on conflict). */
  private def tryCas(
      redis: Redis,
      script: String,
      key: String,
      expected: String,
      value: String
  )(using ExecutionContext): Future[Boolean] =
    val req = Request
      .cmd(Command.EVAL)
      .arg(script)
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
    redis
      .send(Request.cmd(Command.GET).arg(key))
      .asScala
      .map(r => Option(r).map(_.toString))
      .flatMap: raw =>
        step(raw).flatMap:
          case Left(a)                                   => Future.successful(a)
          case Right((json, a, _)) if raw.contains(json) => Future.successful(a)
          case Right((json, a, onCommit)) =>
            tryCas(redis, casScript, key, raw.getOrElse(""), json).flatMap:
              case true => onCommit().map(_ => a)
              case false if attemptsLeft > 1 =>
                casLoop(redis, key, onExhausted, attemptsLeft - 1)(step)
              case false => onExhausted
