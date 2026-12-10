"use client";

import { Avatar, AvatarFallback } from "@/ui/components/avatar";
import { BotToneIcon } from "@/features/lobby/components/BotToneIcon";
import type { BotTone } from "@wizard/protocol";
import { Bot as BotIcon, Brain, Crown, Dices, LockKeyhole } from "lucide-react";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from "@/ui/components/popover";
import { Button } from "@/ui/components/button";
import { t } from "@/ui/i18n/core";
import { chatStore } from "@/features/chat/store";
const chatI18n = t("chat");
const lobbyI18n = t("lobby");

export interface PlayerAvatarProps {
  playerId: number;
  name: string;
  isBot?: boolean;
  botDifficulty?: string | null;
  botTone?: BotTone;
  isMe?: boolean;
  isOnline?: boolean;
  showDot?: boolean;
  interactive?: boolean;
  compact?: boolean;
  className?: string;
}

export function BotDifficultyIcon({
  difficulty,
  className,
}: {
  difficulty?: string | null;
  className?: string;
}) {
  switch (difficulty) {
    case "Dumb":
    case "Easy":
      return <Dices className={className} />;
    case "Hard":
    case "Normal":
    case "Prolog":
      return <Brain className={className} />;
    case "Impossible":
      return <Crown className={className} />;
    default:
      return <BotIcon className={className} />;
  }
}

export function PlayerAvatar({
  playerId,
  name,
  isBot = false,
  botDifficulty,
  botTone,
  isMe = false,
  isOnline = false,
  showDot = false,
  interactive = true,
  compact = false,
  className = "h-12 w-12",
}: PlayerAvatarProps) {
  const fallbackText = isMe
    ? lobbyI18n.playersCard.youBadge.replace(/[()]/g, "")
    : `P${playerId}`;

  const openPrivateChat = () => {
    chatStore.getState().openPrivateChat(playerId);
  };

  const resolvedBotTone: BotTone = botTone ?? "Friendly";
  const botBorderClass =
    resolvedBotTone === "Toxic"
      ? "border border-[#C6FF00]/60"
      : resolvedBotTone === "Friendly"
        ? "border border-fuchsia-400/55"
        : "border border-zinc-600/50";
  const botIconColorClass =
    resolvedBotTone === "Toxic"
      ? "text-[#C6FF00]"
      : resolvedBotTone === "Friendly"
        ? "text-fuchsia-400"
        : "text-zinc-400";

  const avatar = (
    <div className="relative inline-block shrink-0">
      <Avatar
        className={`${className} ${isBot ? botBorderClass : ""} ${isMe ? "ring-2 ring-zinc-400/60" : "ring-2 ring-transparent transition hover:ring-zinc-400/60"}`}
      >
        <AvatarFallback
          className={
            isBot
              ? "bg-zinc-900 text-zinc-400"
              : isMe
                ? "bg-zinc-800/50 text-zinc-200"
                : "bg-zinc-800 text-zinc-300 font-semibold"
          }
        >
          {isBot ? (
            <BotDifficultyIcon
              difficulty={botDifficulty}
              className={`${compact ? "size-3.5" : "size-6"} ${botIconColorClass}`}
            />
          ) : (
            <span className={`${compact ? "text-[9px]" : "text-xs"} font-bold`}>
              {fallbackText}
            </span>
          )}
        </AvatarFallback>
      </Avatar>
      {isBot
        ? !compact &&
          resolvedBotTone !== "Silent" && (
            <span
              title={lobbyI18n.botTone[resolvedBotTone]}
              className="absolute -bottom-1 -right-1 z-10 grid size-5 place-items-center rounded-full bg-zinc-950 ring-1 ring-zinc-700"
            >
              <BotToneIcon tone={resolvedBotTone} className="size-3.5" />
            </span>
          )
        : showDot && (
            <span
              className={`absolute -bottom-0.5 -right-0.5 z-10 block h-3.5 w-3.5 rounded-full ring-2 ring-zinc-900 ${
                isOnline ? "bg-emerald-500" : "bg-slate-500"
              }`}
            />
          )}
    </div>
  );

  if (!interactive || isMe || isBot) {
    return avatar;
  }

  return (
    <Popover>
      <PopoverTrigger
        aria-label={chatI18n.actionsFor(name)}
        className="shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-zinc-400"
      >
        {avatar}
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="w-64 gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-3 text-white"
      >
        <PopoverHeader>
          <PopoverTitle className="text-sm">{name}</PopoverTitle>
          <PopoverDescription className="text-xs text-zinc-400">
            {chatI18n.privateDescription}
          </PopoverDescription>
        </PopoverHeader>
        <PopoverClose
          render={
            <Button
              className="w-full bg-zinc-100 text-zinc-900 hover:bg-zinc-200"
              onClick={openPrivateChat}
            />
          }
        >
          <LockKeyhole className="w-4 h-4 mr-2" /> {chatI18n.startPrivate}
        </PopoverClose>
      </PopoverContent>
    </Popover>
  );
}
