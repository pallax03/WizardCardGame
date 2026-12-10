package io.github.pallax03.wizard.domain.lobby

/** Defines the AI reasoning strategy assigned to automated bot players. */
enum BotsDifficulty:
  case Dumb, Hard, Impossible

/** Conversational tone assigned to a bot seat in the lobby. */
enum BotTone:
  case Silent, Friendly, Toxic

/** Lobby-wide preset controlling how conversational tones are assigned to bot seats. */
enum BotTonePreset:
  case Silent, Friendly, Toxic, Mixed

  /** Resolves the tone for a newly added native bot seat based on current lobby bots. */
  def resolveForNewBot(existingBots: List[Player]): BotTone = this match
    case Silent   => BotTone.Silent
    case Friendly => BotTone.Friendly
    case Toxic    => BotTone.Toxic
    case Mixed =>
      val friendlyCount = existingBots.count(_.bot.exists(_.tone == BotTone.Friendly))
      val toxicCount = existingBots.count(_.bot.exists(_.tone == BotTone.Toxic))
      if friendlyCount <= toxicCount then BotTone.Friendly else BotTone.Toxic

  /** Resolves the tone for an offline human seat temporarily delegated to an AFK bot. */
  def resolveForAfkBot: BotTone = this match
    case Silent        => BotTone.Silent
    case Friendly      => BotTone.Friendly
    case Toxic | Mixed => BotTone.Toxic

  /** Reassigns tones across all bot seats in `players` (humans untouched). */
  def applyToPlayers(players: List[Player]): List[Player] = this match
    case Silent   => setAllBots(players, BotTone.Silent)
    case Friendly => setAllBots(players, BotTone.Friendly)
    case Toxic    => setAllBots(players, BotTone.Toxic)
    case Mixed =>
      val (updatedRev, _, _) = players.foldLeft((List.empty[Player], 0, 0)):
        case ((acc, friendly, toxic), player) =>
          player.bot match
            case None => (player :: acc, friendly, toxic)
            case Some(cfg) if player.isAfkReplacement =>
              (player.copy(bot = Some(cfg.copy(tone = BotTone.Toxic))) :: acc, friendly, toxic + 1)
            case Some(cfg) =>
              val tone = if friendly <= toxic then BotTone.Friendly else BotTone.Toxic
              val nextF = if tone == BotTone.Friendly then friendly + 1 else friendly
              val nextT = if tone == BotTone.Toxic then toxic + 1 else toxic
              (player.copy(bot = Some(cfg.copy(tone = tone))) :: acc, nextF, nextT)
      updatedRev.reverse

  private def setAllBots(players: List[Player], tone: BotTone): List[Player] =
    players.map: p =>
      p.bot.fold(p)(cfg => p.copy(bot = Some(cfg.copy(tone = tone))))

/** Bot-specific configuration pairing AI reasoning strategy with conversational tone. */
case class BotConfig(difficulty: BotsDifficulty, tone: BotTone)
