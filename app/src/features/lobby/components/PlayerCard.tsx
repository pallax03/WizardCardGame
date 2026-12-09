import { useState } from "react";
import { Button } from "@/ui/components/button";
import { X, Loader2, ChevronDown, ChevronUp, Check } from "lucide-react";
import { t } from "@/ui/i18n/core";
const lobbyI18n = t("lobby");
import { PlayerCardProps } from "../types";
import { formatBotDifficulty } from "@/features/lobby-session/presence";
import { GameCardView } from "@/features/game/components/GameCardView";

import { PlayerAvatar } from "@/ui/components/player-avatar";
import type { BotTone } from "@wizard/protocol";

export function PlayerCard({
  player,
  isMe,
  isBot,
  isOnline,
  isRemoving,
  isUpdatingTone = false,
  canRemove,
  onRemoveBot,
  onUpdateBotTone,
  gameData,
}: PlayerCardProps) {
  const [showHand, setShowHand] = useState(false);
  const currentTone: BotTone = player.botTone ?? "Friendly";

  // Styling logic for bid and tricks
  const hasBid = gameData?.bid !== undefined && gameData.bid !== null;

  return (
    <div
      className={`flex flex-col rounded-xl border transition-colors ${
        gameData?.isTurn
          ? "bg-sky-500/10 border-sky-500/40 ring-1 ring-sky-500/30"
          : isMe
            ? "bg-zinc-800/90 border-zinc-500/50 ring-1 ring-zinc-500/30"
            : "bg-zinc-800/60 border-zinc-700/60"
      }`}
    >
      <div className="min-h-17 flex items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <PlayerAvatar
            playerId={player.id}
            name={player.name}
            isBot={isBot}
            botDifficulty={player.difficulty}
            botTone={isBot ? currentTone : undefined}
            isUpdatingTone={isUpdatingTone}
            onUpdateBotTone={
              isBot && onUpdateBotTone
                ? (tone) => onUpdateBotTone(player.id, tone)
                : undefined
            }
            isMe={isMe}
            isOnline={isOnline}
            showDot={true}
          />

          <div className="min-w-0 flex flex-col">
            <p className="font-semibold text-sm flex items-center gap-1.5 truncate">
              <span
                className={`truncate ${gameData?.isTurn ? "text-sky-400" : "text-zinc-100"}`}
              >
                {player.name}
              </span>
              {Boolean(player.isAfkReplacement) && (
                <span className="text-[10px] bg-amber-500/15 text-amber-300 border border-amber-500/30 px-1.5 py-0.2 rounded font-mono shrink-0">
                  AFK
                </span>
              )}
              {isBot && !player.isAfkReplacement && (
                <span className="text-[10px] bg-cyan-500/10 text-cyan-300 border border-cyan-500/25 px-1.5 py-0.2 rounded font-mono shrink-0">
                  BOT
                </span>
              )}
            </p>
            <span className="text-xs text-zinc-400 font-mono truncate">
              {isBot
                ? formatBotDifficulty(player.difficulty, lobbyI18n.botSelection)
                : isOnline
                  ? "Online"
                  : "Offline"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {gameData ? (
            <>
              <div className="flex items-center gap-3 sm:gap-4 shrink-0 text-xs ml-1">
                <div className="flex items-center w-full text-[11px] font-mono justify-end">
                  {hasBid ? (
                    <div className="flex items-center gap-1 font-bold">
                      {(gameData.tricks ?? 0) === gameData.bid ? (
                        <span className="text-emerald-400 flex items-center gap-0.5">
                          {gameData.tricks ?? 0}/{gameData.bid}{" "}
                          <Check className="w-3.5 h-3.5" />
                        </span>
                      ) : (gameData.tricks ?? 0) > gameData.bid! ? (
                        <span className="text-red-500 flex items-center gap-0.5">
                          {gameData.tricks ?? 0}/{gameData.bid}{" "}
                          <X className="w-3.5 h-3.5" />
                        </span>
                      ) : (
                        <span>
                          <span className="text-zinc-400">
                            {gameData.tricks ?? 0}
                          </span>
                          <span className="text-zinc-600 mx-0.5">/</span>
                          <span className="text-amber-400">{gameData.bid}</span>
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="text-zinc-600 font-bold">- / -</div>
                  )}
                </div>
                <div
                  className="text-right font-black text-white whitespace-nowrap"
                  title="Points"
                >
                  {gameData.points ?? 0}{" "}
                  <span className="text-[9px] text-zinc-500 font-normal">
                    {lobbyI18n.pausedSummary.pointsShort}
                  </span>
                </div>
              </div>
            </>
          ) : (
            <>
              {!isMe && canRemove && (
                <Button
                  size="icon"
                  variant="ghost"
                  disabled={isRemoving}
                  title={
                    isBot
                      ? lobbyI18n.playersCard.removeBotTooltip
                      : lobbyI18n.playersCard.removePlayerTooltip
                  }
                  className="h-7 w-7 text-zinc-400 hover:text-red-400 hover:bg-red-950/40"
                  onClick={() => onRemoveBot(player.id)}
                >
                  {isRemoving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-red-400" />
                  ) : (
                    <X className="w-3.5 h-3.5" />
                  )}
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Hand section if available */}
      {gameData?.hand && gameData.hand.length > 0 && (
        <div className="border-t border-zinc-700/50 bg-zinc-900/30 rounded-b-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowHand(!showHand)}
            className="w-full flex items-center justify-between px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            <span>
              {lobbyI18n.pausedSummary?.yourHand
                ? lobbyI18n.pausedSummary.yourHand(gameData.hand.length)
                : `La tua mano (${gameData.hand.length})`}
            </span>
            {showHand ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>

          {showHand && (
            <div className="p-3 pt-0 grid grid-rows-2 grid-flow-col gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory justify-start">
              {gameData.hand.map((card, index) => (
                <div key={index} className="shrink-0 snap-center">
                  <GameCardView card={card} size="sm" isClickable={false} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
