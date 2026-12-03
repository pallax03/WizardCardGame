package io.github.pallax03.wizard.adapters.outbound.redis

import io.vertx.redis.client.{Command, Request}

/** Redis utility constants and request formatting helpers. */
object RedisUtil:
  /** Default TTL in seconds for lobby and active game session state keys (24 hours). */
  val DEFAULT_TTL: String = "86400"

  def setWithDefaultTTL(key: String, value: String, ttl: String = DEFAULT_TTL): Request =
    Request.cmd(Command.SET).arg(key).arg(value).arg("EX").arg(ttl)
