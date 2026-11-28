package io.github.pallax03.wizard.engine.adapters.redis

import scala.concurrent.{ExecutionContext, Future}

import io.vertx.redis.client.{Command, Redis, Request}

import io.github.pallax03.wizard.util.FutureSyntax.*
import io.github.pallax03.wizard.util.RedisUtil

/** Redis Lua scripts and shared Compare-And-Swap (CAS) execution helper. */
private[redis] object RedisCasScripts:

  val MaxRetries: Int = 5

  /** CAS Lua script for optimistic concurrency control on lobby state (`version` check). */
  val casLobbyScript: String =
    s"""
      |local currentStr = redis.call('GET', KEYS[1])
      |if not currentStr then
      |  if tonumber(ARGV[1]) ~= 0 then return 0 end
      |else
      |  local currentObj = cjson.decode(currentStr)
      |  if currentObj.version ~= tonumber(ARGV[1]) then return 0 end
      |end
      |redis.call('SET', KEYS[1], ARGV[2], 'EX', ${RedisUtil.DEFAULT_TTL})
      |return 1
      |""".stripMargin

  /** CAS Lua script for optimistic concurrency control on raw serialized game state. */
  val casGameScript: String =
    s"""
      |if redis.call('GET', KEYS[1]) == ARGV[1] then
      |  redis.call('SET', KEYS[1], ARGV[2], 'EX', ${RedisUtil.DEFAULT_TTL})
      |  return 1
      |else
      |  return 0
      |end
      |""".stripMargin

  /** Executes a single-key Redis CAS Lua script (`1` on match, `0` on conflict). */
  def tryCas(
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
