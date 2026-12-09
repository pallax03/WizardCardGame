"use client";

import type { BotTone } from "@wizard/protocol";
import { ArrowRight, ArrowRightFromLine, Check, Trophy, X } from "lucide-react";
import { PlayerAvatar } from "@/ui/components/player-avatar";
import { isBotPlayer } from "@/features/lobby-session/presence";
import type { LobbyPlayer } from "@/features/lobby-session/types";
import { t } from "@/ui/i18n/core";
import { cn } from "@/lib/utils";

const lobbyI18n = t("lobby");
const gameI18n = t("game");

interface GamePlayerCardProps {
  player: LobbyPlayer;
  isMe: boolean;
  isCurrentTurn: boolean;
  isTrickStarter: boolean;
  rank?: number;
  bid?: number | null;
  tricks: number;
  score: number;
  timerPct?: number;
  isLowTime?: boolean;
  hideAvatarOnMobile?: boolean;
  onClick?: () => void;
  className?: string;
}

export function GamePlayerCard({
  player,
  isMe,
  isCurrentTurn,
  isTrickStarter,
  rank,
  bid,
  tricks,
  score,
  timerPct,
  isLowTime = false,
  hideAvatarOnMobile = false,
  onClick,
  className,
}: GamePlayerCardProps) {
  const isBot = isBotPlayer(player);
  const botTone: BotTone =
    (player.botTone as BotTone | undefined) ?? "Friendly";
  const hasBid = bid !== undefined && bid !== null;
  const bidHit = hasBid && tricks === bid;
  const bidBust = hasBid && tricks > bid;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (onClick && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onClick();
        }
      }}
      className={cn(
        "relative flex items-center rounded-2xl border transition-all overflow-hidden text-left cursor-pointer active:scale-95 min-w-0",
        hideAvatarOnMobile ? "gap-1.5 sm:gap-2 p-2 sm:p-2.5" : "gap-2.5 p-2.5",
        isCurrentTurn
          ? "bg-sky-500/12 border-sky-400/60 ring-1 ring-sky-400/35 shadow-lg shadow-sky-900/20"
          : isMe
            ? "bg-zinc-800/85 border-zinc-500/60 hover:bg-zinc-700/80"
            : "bg-zinc-900/70 border-zinc-800/90 hover:bg-zinc-800/80",
        className,
      )}
    >
      {bidHit && (
        <Check
          className="absolute left-1/2 -translate-x-1/2 -bottom-2 size-12 text-emerald-400 opacity-20 pointer-events-none"
          strokeWidth={3.5}
        />
      )}
      {bidBust && (
        <X
          className="absolute left-1/2 -translate-x-1/2 -bottom-2 size-12 text-rose-500 opacity-20 pointer-events-none"
          strokeWidth={3.5}
        />
      )}

      <div
        className={hideAvatarOnMobile ? "hidden sm:block shrink-0" : "shrink-0"}
      >
        <PlayerAvatar
          playerId={player.id}
          name={player.name}
          isBot={isBot}
          botDifficulty={player.difficulty}
          botTone={isBot ? botTone : undefined}
          isMe={isMe}
          isOnline={player.isOnline ?? true}
          showDot={true}
          interactive={false}
          className="h-9 w-9 md:h-10 md:w-10"
        />
      </div>

      <div className="flex flex-col justify-between min-w-0 flex-1 gap-1">
        <div className="flex items-center justify-between gap-1 min-w-0">
          <span
            className={cn(
              "flex items-center gap-1 text-xs md:text-sm font-bold truncate",
              isCurrentTurn ? "text-sky-300" : "text-zinc-100",
            )}
          >
            {rank === 1 && score > 0 ? (
              <Trophy className="size-3.5 md:size-4 text-amber-400 shrink-0" />
            ) : rank !== undefined ? (
              <span className="text-zinc-500 font-mono text-[10px] md:text-xs shrink-0">
                #{rank}
              </span>
            ) : null}
            <span className="truncate">{player.name}</span>
          </span>

          <div className="flex items-center gap-1 shrink-0">
            {isTrickStarter ? (
              <span
                title={gameI18n.trick_starter_tooltip}
                className="inline-flex items-center text-white drop-shadow-[0_0_6px_rgba(255,255,255,0.85)] shrink-0"
              >
                <ArrowRightFromLine
                  className="size-3.5 md:size-4"
                  strokeWidth={3}
                />
              </span>
            ) : (
              <span
                title={gameI18n.turn_order_tooltip}
                className="inline-flex items-center text-zinc-600 shrink-0"
              >
                <ArrowRight className="size-3" strokeWidth={2} />
              </span>
            )}
          </div>
        </div>

        <div
          className={cn(
            "flex justify-between items-baseline gap-1 w-full font-mono whitespace-nowrap",
            hideAvatarOnMobile
              ? "text-xs sm:text-sm md:text-base"
              : "text-sm md:text-base",
          )}
        >
          {hasBid ? (
            <div className="font-black shrink-0 whitespace-nowrap">
              {bidHit ? (
                <span className="text-emerald-400">
                  {tricks}/{bid}
                </span>
              ) : bidBust ? (
                <span className="text-rose-400">
                  {tricks}/{bid}
                </span>
              ) : (
                <span>
                  <span className="text-zinc-300">{tricks}</span>
                  <span className="text-zinc-600">/</span>
                  <span className="text-amber-400">{bid}</span>
                </span>
              )}
            </div>
          ) : (
            <div className="text-zinc-600 font-black shrink-0 whitespace-nowrap">
              -/-
            </div>
          )}
          <div className="font-black text-white text-right shrink-0 whitespace-nowrap">
            {score}
            <span className="text-[10px] md:text-xs text-zinc-400 font-semibold ml-0.5">
              {lobbyI18n.pausedSummary.pointsShort}
            </span>
          </div>
        </div>
      </div>

      {isCurrentTurn && timerPct !== undefined && (
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none z-10"
          style={{ borderRadius: "16px" }}
        >
          <rect
            x="0"
            y="0"
            width="100%"
            height="100%"
            rx="16"
            ry="16"
            fill="none"
            stroke={isLowTime ? "#ef4444" : "#38bdf8"}
            strokeWidth="4"
            pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={100 - timerPct}
            className="transition-all duration-1000 ease-linear drop-shadow-md"
          />
        </svg>
      )}
    </div>
  );
}
