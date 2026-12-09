package io.github.pallax03.wizard.domain.lobby

import io.github.pallax03.wizard.domain.model.basic.PlayerId

import org.scalatest.EitherValues
import org.scalatest.matchers.should.Matchers
import org.scalatest.wordspec.AnyWordSpec

class LobbyLifecycleSpec extends AnyWordSpec with Matchers with EitherValues:

  import LobbyTestDSL.*

  "LobbyLifecycle" when:
    val p1 = PlayerId(0)
    val p2 = PlayerId(1)
    val alice = human(p1, "s1")
    val bob = human(p2, "s2")
    val ai = bot(PlayerId(2))

    "creating an empty lobby" should:
      "initialize WAITING status, empty players, and default configuration" in:
        val lobby = Lobby.empty(defaultLobbyId)
        lobby.uuid shouldBe defaultLobbyId
        lobby.players shouldBe empty
        lobby.status shouldBe LobbyStatus.WAITING
        lobby.configuration shouldBe GameConfiguration()
        lobby.hasNoHumans shouldBe true

    "starting, pausing, and returning to lobby" should:
      "transition WAITING -> IN_GAME -> PAUSED -> WAITING and reject invalid states" in:
        val waiting = (alice - bob - ai).asLobby()
        waiting.hasNoHumans shouldBe false
        waiting.ensureGameActive shouldBe Left(LobbyError.GameNotFound)
        waiting.ensureInGame shouldBe Left(LobbyError.GamePaused)
        waiting.pause shouldBe Left(LobbyError.GameNotFound)
        waiting.returnToLobby shouldBe Left(LobbyError.GameNotFound)

        val inGame = waiting.start.value
        inGame.status shouldBe LobbyStatus.IN_GAME
        inGame.ensureGameActive shouldBe Right(())
        inGame.ensureInGame shouldBe Right(())
        inGame.returnToLobby shouldBe Left(LobbyError.GameInProgress)

        val paused = inGame.pause.value
        paused.status shouldBe LobbyStatus.PAUSED
        paused.ensureInGame shouldBe Left(LobbyError.GamePaused)
        paused.start.value.status shouldBe LobbyStatus.IN_GAME
        paused.returnToLobby.value.status shouldBe LobbyStatus.WAITING

        inGame.finish.status shouldBe LobbyStatus.FINISHED
        inGame.finish.returnToLobby.value.status shouldBe LobbyStatus.WAITING
        inGame.resetToWaiting.status shouldBe LobbyStatus.WAITING

    "updating configuration and removing players" should:
      "validate configuration bounds and re-tone existing native and AFK bots" in:
        val afkBot = human(PlayerId(3), "s3").replaceWithABot()
        val lobby = (alice - bob - ai - bot(PlayerId(4)) - afkBot).asLobby()
        lobby.updateConfiguration(GameConfiguration(timer = 10)).left.value shouldBe
          a[LobbyError.ConfigurationInvalid]

        val silentCfg =
          GameConfiguration(timer = 45, maxStrikes = 3, botTonePreset = BotTonePreset.Silent)
        val silentUpdated = lobby.updateConfiguration(silentCfg).value
        silentUpdated.configuration shouldBe silentCfg
        silentUpdated.players.filter(_.isBot).flatMap(_.bot.map(_.tone)) shouldBe List(
          BotTone.Silent,
          BotTone.Silent,
          BotTone.Silent
        )

        val mixedCfg = silentCfg.copy(botTonePreset = BotTonePreset.Mixed)
        val mixedUpdated = silentUpdated.updateConfiguration(mixedCfg).value
        val mixedTones = mixedUpdated.players.filter(_.isBot).flatMap(_.bot.map(_.tone))
        mixedTones should not contain BotTone.Silent
        mixedTones.last shouldBe BotTone.Toxic

      "reject removePlayer when lobby is not WAITING" in:
        (alice - bob - ai).asLobby(LobbyStatus.IN_GAME).removePlayer(p1) shouldBe
          Left(LobbyError.GameInProgress)
