"use client";

import { Avatar, AvatarFallback } from "@/ui/components/avatar";
import { BotToneIcon } from "@/features/lobby/components/BotToneSelect";
import { BOT_TONES, type BotTone } from "@wizard/protocol";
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
  onUpdateBotTone?: (tone: BotTone) => void | Promise<void>;
  isUpdatingTone?: boolean;
  isMe?: boolean;
  isOnline?: boolean;
  showDot?: boolean;
  className?: string;
}

function BotDifficultyIcon({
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
  onUpdateBotTone,
  isUpdatingTone = false,
  isMe = false,
  isOnline = false,
  showDot = false,
  className = "h-10 w-10",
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
      ? "border border-rose-500/40"
      : resolvedBotTone === "Friendly"
        ? "border border-sky-500/40"
        : "border border-zinc-600/50";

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
              className="w-1/2 h-1/2"
            />
          ) : (
            <span className="text-[10px]">{fallbackText}</span>
          )}
        </AvatarFallback>
      </Avatar>
      {isBot ? (
        <span className="absolute -bottom-1 -right-1 z-10 grid size-5 place-items-center rounded-full bg-zinc-950 ring-1 ring-zinc-700">
          <BotToneIcon tone={resolvedBotTone} className="size-3.5" />
        </span>
      ) : (
        showDot && (
          <span
            className={`absolute -bottom-0.5 -right-0.5 z-10 block h-3 w-3 rounded-full ring-2 ring-zinc-900 ${
              isOnline ? "bg-emerald-500" : "bg-slate-500"
            }`}
          />
        )
      )}
    </div>
  );

  if (isMe) {
    return avatar;
  }

  if (isBot) {
    if (!onUpdateBotTone) {
      return avatar;
    }
    return (
      <Popover>
        <PopoverTrigger
          aria-label={lobbyI18n.botTone[resolvedBotTone]}
          className="shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 cursor-pointer"
        >
          {avatar}
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          className="z-200 w-44 gap-1.5 rounded-2xl border border-zinc-800 bg-zinc-900 p-2 text-white"
        >
          {BOT_TONES.map((tone) => {
            const active = resolvedBotTone === tone;
            return (
              <PopoverClose
                key={tone}
                render={
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isUpdatingTone}
                    className={`w-full justify-start gap-2 text-xs ${
                      active
                        ? "bg-zinc-800 text-white font-semibold"
                        : "text-zinc-300 hover:bg-zinc-800/60 hover:text-white"
                    }`}
                    onClick={() => void onUpdateBotTone(tone)}
                  />
                }
              >
                <BotToneIcon tone={tone} className="size-3.5 shrink-0" />
                <span>{lobbyI18n.botTone[tone]}</span>
              </PopoverClose>
            );
          })}
        </PopoverContent>
      </Popover>
    );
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
