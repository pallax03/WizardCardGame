"use client";

import type { BotTone } from "@wizard/protocol";
import { motion } from "motion/react";
import { ArrowRightFromLine, Trophy } from "lucide-react";
import { PlayerAvatar } from "@/ui/components/player-avatar";
import { isBotPlayer } from "@/features/lobby-session/presence";
import type { LobbyPlayer } from "@/features/lobby-session/types";
import { GameCardView } from "./GameCardView";
import type { Card, CardColor } from "../types";
import { t } from "@/ui/i18n/core";

const gameI18n = t("game");

interface TablePlayedCardProps {
  card: Card;
  player?: LobbyPlayer;
  playerName: string;
  isMe: boolean;
  isWinning: boolean;
  isTrickStarter: boolean;
  neonColor: CardColor | null;
}

function getIdentityStyles(
  isWinning: boolean,
  isMe: boolean,
  botTone?: BotTone,
) {
  if (isWinning) {
    return {
      bar: "border-amber-400 bg-amber-950/92 text-amber-50 shadow-[0_0_16px_rgba(251,191,36,0.35)]",
      ring: "ring-2 ring-amber-400 bg-zinc-950 shadow-[0_0_12px_rgba(251,191,36,0.7)]",
    };
  }
  if (botTone === "Toxic") {
    return {
      bar: "border-[#C6FF00]/80 bg-zinc-950/95 text-zinc-100 shadow-[0_0_12px_rgba(198,255,0,0.2)]",
      ring: "ring-2 ring-[#C6FF00]/85 bg-zinc-950",
    };
  }
  if (botTone === "Friendly") {
    return {
      bar: "border-fuchsia-400/80 bg-zinc-950/95 text-zinc-100 shadow-[0_0_12px_rgba(232,121,249,0.2)]",
      ring: "ring-2 ring-fuchsia-400/85 bg-zinc-950",
    };
  }
  if (isMe) {
    return {
      bar: "border-white/80 bg-zinc-900/95 text-white shadow-[0_0_12px_rgba(255,255,255,0.2)]",
      ring: "ring-2 ring-white/90 bg-zinc-950",
    };
  }
  return {
    bar: "border-zinc-600/85 bg-zinc-950/95 text-zinc-200",
    ring: "ring-2 ring-zinc-600 bg-zinc-950",
  };
}

export function TablePlayedCard({
  card,
  player,
  playerName,
  isMe,
  isWinning,
  isTrickStarter,
  neonColor,
}: TablePlayedCardProps) {
  const isBot = player ? isBotPlayer(player) : false;
  const botTone: BotTone | undefined = isBot
    ? ((player?.botTone as BotTone | undefined) ?? "Friendly")
    : undefined;
  const styles = getIdentityStyles(isWinning, isMe, botTone);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.82, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: "spring", stiffness: 420, damping: 26 }}
      className="flex flex-col items-center"
    >
      <div
        className={`transition-all relative ${
          isWinning ? "scale-105 shadow-xl z-10" : "scale-95 opacity-90"
        }`}
      >
        <GameCardView
          card={card}
          size="sm"
          isClickable={false}
          neonColor={neonColor}
        />
      </div>

      {/* B2 Badge: Full Pill overlapping card bottom with oversized avatar on left */}
      <div
        className={`relative -mt-3 z-20 h-6 sm:h-6.5 rounded-full border-2 shadow-md backdrop-blur-md whitespace-nowrap flex items-center gap-1 text-[10px] sm:text-[11px] font-black ${
          player ? "pl-8 sm:pl-9.5 pr-2.5" : "px-2.5"
        } ${styles.bar}`}
      >
        {player && (
          <div
            className={`absolute -left-1.5 top-1/2 -translate-y-1/2 rounded-full ${styles.ring}`}
          >
            <PlayerAvatar
              playerId={player.id}
              name={player.name}
              isBot={isBot}
              botDifficulty={player.difficulty}
              botTone={botTone}
              isMe={isMe}
              isOnline={player.isOnline ?? true}
              showDot={false}
              interactive={false}
              compact={true}
              className="h-7 w-7 sm:h-8 sm:w-8"
            />
            {isWinning && (
              <span className="absolute -top-1.5 -left-1 grid size-4 place-items-center rounded-full bg-amber-400 text-zinc-950 shadow">
                <Trophy className="size-2.5" strokeWidth={3} />
              </span>
            )}
          </div>
        )}
        {!player && isWinning && (
          <Trophy className="size-3 text-amber-400 shrink-0" />
        )}
        <span className="truncate max-w-18">{playerName}</span>
        {isTrickStarter && (
          <span
            title={gameI18n.trick_starter_tooltip}
            className="inline-flex items-center shrink-0 text-white"
          >
            <ArrowRightFromLine className="size-2.5" strokeWidth={3} />
          </span>
        )}
      </div>
    </motion.div>
  );
}
