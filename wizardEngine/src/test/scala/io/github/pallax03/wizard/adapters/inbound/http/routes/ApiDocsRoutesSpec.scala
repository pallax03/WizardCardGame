package io.github.pallax03.wizard.adapters.inbound.http.routes

import java.io.StringReader
import javax.xml.parsers.DocumentBuilderFactory

import io.github.pallax03.wizard.adapters.inbound.http.{ApiSupport, HttpTestDSL}
import io.github.pallax03.wizard.adapters.inbound.ws.WebSocketEndpoints
import io.github.pallax03.wizard.application.ports.outbound.{
  InMemoryLobbyStatePort,
  StubAIPort,
  StubInboundPort
}
import io.github.pallax03.wizard.application.services.{AIService, LobbyService}

import org.xml.sax.InputSource
import sttp.apispec.asyncapi.circe.yaml.*
import sttp.apispec.openapi.circe.yaml.*
import sttp.model.StatusCode
import sttp.tapir.docs.asyncapi.AsyncAPIInterpreter
import sttp.tapir.docs.openapi.OpenAPIDocsInterpreter

import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AsyncWordSpec

class ApiDocsRoutesSpec extends AsyncWordSpec with Matchers with HttpTestDSL:

  private val lobbyPort = InMemoryLobbyStatePort()
  private val inboundPort = StubInboundPort()
  private val aiService = AIService(StubAIPort(), inboundPort)

  private val domainEndpoints =
    LobbyRoutes(lobbyPort, LobbyService(lobbyPort, inboundPort)).all ++
      ActionRoutes(lobbyPort, inboundPort).all ++
      AIRoutes(lobbyPort, aiService).all

  "API Specifications" should:
    "version all REST endpoints under ApiSupport.LobbiesBasePath in OpenAPI" in:
      val openApi = OpenAPIDocsInterpreter()
        .toOpenAPI(domainEndpoints.map(_.endpoint), "Wizard", ApiSupport.ApiVersion)
      val paths = openApi.paths.pathItems.keys.toList
      paths should not be empty
      all(paths) should startWith(ApiSupport.LobbiesBasePath)

      val yaml = openApi.toYaml
      yaml should include("PlayerGameState")
      yaml should include("Scoreboard")
      yaml should include("Trump")
      yaml should include("ErrorResponse")
      yaml should include("BoundsErrorResponse")
      yaml should include("BotTone")
      yaml should include("/bots/{botId}/tone")

    "expose versioned WebSocket channel in AsyncAPI and Vert.x router" in:
      WebSocketEndpoints.vertxRoutePath shouldBe ApiSupport.WsLobbyRoutePattern

      val asyncApi = AsyncAPIInterpreter().toAsyncAPI(
        WebSocketEndpoints.lobbyEvents,
        "Wizard Game Engine WebSocket API",
        ApiSupport.ApiVersion
      )
      asyncApi.channels.keys should contain(ApiSupport.WsLobbyChannelTemplate)
      val yaml = asyncApi.toYaml
      yaml should include("WizardEvent")
      yaml should include("SystemEvent")
      yaml should include("BotToneChangedFields")
      yaml should include("BotTone")
      yaml should include("ChatMessage")
      yaml should include("GameStarted")
      yaml should include("RoundStarted")

    "serve AsyncAPI YAML and valid XHTML UI via ApiDocsRoutes" in:
      withEndpoints(ApiDocsRoutes(domainEndpoints).all):
        for
          yamlRes <- get(ApiSupport.AsyncApiYamlPath)
          uiRes <- get(ApiSupport.AsyncApiUiPath)
        yield
          yamlRes.code shouldBe StatusCode.Ok
          yamlRes.body.value should include(ApiSupport.WsLobbyChannelTemplate)

          uiRes.code shouldBe StatusCode.Ok
          val html = uiRes.body.value
          html should include(ApiSupport.AsyncApiYamlPath)
          html should include("AsyncApiStandalone.render")

          val doc = DocumentBuilderFactory
            .newInstance()
            .newDocumentBuilder()
            .parse(InputSource(StringReader(html)))
          doc.getDocumentElement.getTagName shouldBe "html"
          doc.getDocumentElement.getAttribute("data-theme") shouldBe "dark"
