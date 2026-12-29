package io.github.pallax03.wizard.e2e

import java.net.URI
import java.net.http.{HttpClient, HttpRequest, HttpResponse}
import java.util.concurrent.TimeoutException

import scala.collection.mutable
import scala.concurrent.duration.*
import scala.concurrent.{ExecutionContext, Future, Promise}
import scala.jdk.FutureConverters.*

import io.circe.parser.parse as parseJson
import io.circe.{Decoder, Encoder, Error as CirceError, JsonObject}

import io.vertx.core.Vertx
import io.vertx.core.http.{WebSocket, WebSocketClient}

import io.github.pallax03.wizard.adapters.inbound.http.ApiSupport
import io.github.pallax03.wizard.adapters.inbound.ws.WebSocketEndpoints
import io.github.pallax03.wizard.domain.lobby.{ChatMessage, LobbyId, SystemEvent}
import io.github.pallax03.wizard.domain.model.basic.PlayerId
import io.github.pallax03.wizard.domain.model.events.WizardEvent
import io.github.pallax03.wizard.presentation.domain.lobby.SystemEventCodecs.given
import io.github.pallax03.wizard.presentation.domain.model.WizardEventsCodecs.given
import io.github.pallax03.wizard.presentation.domain.model.basic.PlayerIdCodecs.given
import io.github.pallax03.wizard.presentation.syntax.CodecSyntax.*
import io.github.pallax03.wizard.presentation.ws.WsMessageCodecs.given
import io.github.pallax03.wizard.util.FutureSyntax.*

/** Minimal HTTP response wrapper with Circe JSON decoding. */
final case class RawHttpResponse(status: Int, body: String):
  def bodyAs[A: Decoder]: Either[CirceError, A] = body.decodeAs[A]

/** Full wire envelope decoded from WebSocket frames without requiring production codecs for all events. */
enum E2EWsFrame:
  case Chat(msg: ChatMessage)
  case System(ev: SystemEvent)
  case Event(
      eventType: String,
      action: String,
      playerId: Option[PlayerId],
      destinationId: Option[PlayerId],
      fields: JsonObject,
      decoded: Option[WizardEvent]
  )

object E2EWsFrame:
  def decode(raw: String): Option[E2EWsFrame] =
    parseJson(raw).toOption.flatMap: json =>
      json
        .as[ChatMessage]
        .toOption
        .map(E2EWsFrame.Chat.apply)
        .orElse(json.as[SystemEvent].toOption.map(E2EWsFrame.System.apply))
        .orElse:
          val ev = json.hcursor.downField("event")
          for
            eventType <- ev.get[String]("type").toOption
            action <- ev.get[String]("action").toOption
          yield
            val playerId = ev.get[PlayerId]("playerId").toOption
            val destinationId = ev.get[PlayerId]("destinationId").toOption
            val fields = ev.get[JsonObject]("fields").toOption.getOrElse(JsonObject.empty)
            E2EWsFrame.Event(
              eventType,
              action,
              playerId,
              destinationId,
              fields,
              json.as[WizardEvent].toOption
            )

/** Lightweight JDK HTTP client targeting the live Vert.x REST server. */
final class E2EHttpClient(baseUrl: String)(using ExecutionContext):
  private val client = HttpClient.newHttpClient()

  def get(path: String, bearer: Option[String] = None): Future[RawHttpResponse] =
    send(requestBuilder(path, bearer).GET().build())

  def post(path: String, bearer: Option[String] = None): Future[RawHttpResponse] =
    send(requestBuilder(path, bearer).POST(HttpRequest.BodyPublishers.noBody()).build())

  def postJson[A: Encoder](
      path: String,
      payload: A,
      bearer: Option[String] = None
  ): Future[RawHttpResponse] =
    val req = requestBuilder(path, bearer)
      .header("Content-Type", "application/json")
      .POST(HttpRequest.BodyPublishers.ofString(payload.toJson))
      .build()
    send(req)

  private def requestBuilder(path: String, bearer: Option[String]): HttpRequest.Builder =
    val builder = HttpRequest.newBuilder(URI.create(s"$baseUrl$path"))
    bearer.fold(builder)(token => builder.header("Authorization", s"Bearer $token"))

  private def send(request: HttpRequest): Future[RawHttpResponse] =
    client
      .sendAsync(request, HttpResponse.BodyHandlers.ofString())
      .asScala
      .map(res => RawHttpResponse(res.statusCode(), res.body()))

/**
 * Buffering WebSocket test client decoding incoming frames into [[E2EWsFrame]].
 *
 * Messages arriving before `awaitMessage` are buffered in FIFO order so assertions never miss
 * fast broadcasts or depend on `Thread.sleep`.
 */
final class E2EWsClient private (ws: WebSocket, vertx: Vertx):
  private final case class Waiter(
      matches: E2EWsFrame => Boolean,
      complete: E2EWsFrame => Unit
  )

  private val inbox = mutable.ListBuffer.empty[E2EWsFrame]
  private val waiters = mutable.ListBuffer.empty[Waiter]

  ws.textMessageHandler: raw =>
    E2EWsFrame.decode(raw).foreach(onMessage)

  private def onMessage(msg: E2EWsFrame): Unit =
    val matchedWaiter = synchronized:
      val idx = waiters.indexWhere(_.matches(msg))
      if idx >= 0 then Some(waiters.remove(idx))
      else
        inbox.addOne(msg)
        None
    matchedWaiter.foreach(_.complete(msg))

  def awaitMessage[A](
      label: String = "message",
      timeout: FiniteDuration = 5.seconds
  )(
      pf: PartialFunction[E2EWsFrame, A]
  )(using ExecutionContext): Future[A] =
    val promise = Promise[E2EWsFrame]()
    val buffered = synchronized:
      val idx = inbox.indexWhere(pf.isDefinedAt)
      if idx >= 0 then Some(inbox.remove(idx))
      else
        val waiter = Waiter(pf.isDefinedAt, msg => promise.trySuccess(msg))
        waiters.addOne(waiter)
        None

    buffered match
      case Some(msg) => Future.successful(pf(msg))
      case None =>
        val timerId = vertx.setTimer(
          timeout.toMillis,
          _ =>
            val summary = synchronized(inbox.map(_.toString).mkString(", "))
            promise.tryFailure(
              new TimeoutException(
                s"Timed out after $timeout waiting for WebSocket '$label' (buffered: [$summary])"
              )
            )
        )
        promise.future
          .andThen(_ => vertx.cancelTimer(timerId))
          .map(pf)

  def hasBuffered(predicate: E2EWsFrame => Boolean): Boolean =
    synchronized(inbox.exists(predicate))

  def sendChat(msg: ChatMessage)(using ExecutionContext): Future[Unit] =
    ws.writeTextMessage(msg.toJson).asScala.map(_ => ())

  def close()(using ExecutionContext): Future[Unit] =
    if ws.isClosed then Future.unit
    else ws.close().asScala.map(_ => ())

object E2EWsClient:
  private def wsPath(lobbyId: LobbyId, secret: String): String =
    s"${ApiSupport.WsLobbyChannelTemplate.replace(s"{${ApiSupport.LobbyIdParam}}", lobbyId.toString)}?${WebSocketEndpoints.SecretParam}=$secret"

  def connect(
      wsClient: WebSocketClient,
      vertx: Vertx,
      port: Int,
      lobbyId: LobbyId,
      secret: String
  ): Future[E2EWsClient] =
    val promise = Promise[E2EWsClient]()
    wsClient
      .connect(port, "localhost", wsPath(lobbyId, secret))
      .onDone: ar =>
        if ar.succeeded() then promise.success(E2EWsClient(ar.result(), vertx))
        else promise.failure(ar.cause())
    promise.future

  def connectExpectingClose(
      wsClient: WebSocketClient,
      vertx: Vertx,
      port: Int,
      lobbyId: LobbyId,
      secret: String,
      timeout: FiniteDuration = 5.seconds
  )(using ExecutionContext): Future[Short] =
    val closed = Promise[Short]()
    wsClient
      .connect(port, "localhost", wsPath(lobbyId, secret))
      .onDone: ar =>
        if ar.succeeded() then
          val ws = ar.result()
          val timerId = vertx.setTimer(
            timeout.toMillis,
            _ => closed.tryFailure(new TimeoutException(s"WebSocket did not close within $timeout"))
          )
          ws.closeHandler(_ =>
            closed.trySuccess(Option(ws.closeStatusCode()).fold(0.toShort)(_.toShort))
          )
          closed.future.andThen(_ => vertx.cancelTimer(timerId))
        else closed.tryFailure(ar.cause())
    closed.future
