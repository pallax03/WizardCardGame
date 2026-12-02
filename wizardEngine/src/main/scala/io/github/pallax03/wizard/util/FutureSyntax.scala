package io.github.pallax03.wizard.util

import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.{Future, Promise}

import io.vertx.core.{AsyncResult, Promise as VertxPromise, Vertx}
import io.vertx.ext.web.RoutingContext

/** Extension methods for interoperability between Vert.x async futures and Scala concurrency. */
object FutureSyntax:
  extension [T](vFuture: io.vertx.core.Future[T])
    /** Converts a Vert.x asynchronous [[io.vertx.core.Future]] to a standard Scala [[scala.concurrent.Future]]. */
    def asScala: Future[T] =
      val p = Promise[T]()
      vFuture.onDone: ar =>
        if ar.succeeded() then p.success(ar.result()) else p.failure(ar.cause())
      p.future

    /** Registers a completion callback on a Vert.x [[io.vertx.core.Future]] discarding its fluent return. */
    def onDone(f: AsyncResult[T] => Unit): Unit =
      val _ = vFuture.onComplete(ar => f(ar))

    /** Bridges a Vert.x [[io.vertx.core.Future]] into a lifecycle [[io.vertx.core.Promise]]. */
    def completePromise(p: VertxPromise[Void]): Unit =
      vFuture.onDone: ar =>
        if ar.succeeded() then p.complete() else p.fail(ar.cause())

    /** Explicitly discards an intentional fire-and-forget Vert.x [[io.vertx.core.Future]]. */
    def discard(): Unit = ()

  extension [T](future: Future[T])
    /** Executes completion callbacks safely on the Vert.x event loop context of the [[RoutingContext]]. */
    def onVertxComplete(ctx: RoutingContext)(f: scala.util.Try[T] => Unit): Unit =
      future.onComplete(res => ctx.vertx().runOnContext(_ => f(res)))

    /** Runs a [[scala.concurrent.Future]] in fire-and-forget mode, logging any failure. */
    def fireAndForget(context: String): Unit =
      future.failed.foreach(ex => WizardLogger.error(s"$context failed: ${ex.getMessage}", ex))

  extension (vertx: Vertx)
    /** Schedules a periodic task without returning the Vert.x timer ID. */
    def schedulePeriodic(delayMs: Long)(task: => Unit): Unit =
      val _ = vertx.setPeriodic(delayMs, _ => task)

    /** Cancels a Vert.x timer without returning the boolean status. */
    def stopTimer(timerId: Long): Unit =
      val _ = vertx.cancelTimer(timerId)
